import {
  getAll,
  add,
  update,
  remove,
  importBatch,
  exportAsText,
  setStorageAdapter,
  StorageAdapter,
} from '../glossary-manager';

// =========================================================
// In-memory mock storage adapter
// =========================================================

class MockStorageAdapter implements StorageAdapter {
  private store: Record<string, any> = {};

  async get(key: string): Promise<any> {
    return this.store[key];
  }

  async set(key: string, value: any): Promise<void> {
    this.store[key] = value;
  }

  clear(): void {
    this.store = {};
  }
}

// =========================================================
// Tests
// =========================================================

describe('GlossaryManager CRUD', () => {
  let mockStorage: MockStorageAdapter;

  beforeEach(() => {
    mockStorage = new MockStorageAdapter();
    setStorageAdapter(mockStorage);
  });

  // ----- getAll -----

  test('getAll returns empty array initially', async () => {
    const result = await getAll();
    expect(result).toEqual([]);
  });

  // ----- add -----

  test('add succeeds with valid entry', async () => {
    const result = await add({ id: 'id-1', original: 'React', correct: 'React.js' });
    expect(result.success).toBe(true);

    const entries = await getAll();
    expect(entries).toHaveLength(1);
    expect(entries[0].original).toBe('React');
    expect(entries[0].correct).toBe('React.js');
  });

  test('add generates id when not provided', async () => {
    const result = await add({ id: '', original: 'Vue', correct: 'Vue.js' });
    expect(result.success).toBe(true);

    const entries = await getAll();
    expect(entries[0].id).toBeTruthy();
    expect(entries[0].id.length).toBeGreaterThan(0);
  });

  test('add rejects empty original', async () => {
    const result = await add({ id: 'id-1', original: '', correct: 'something' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('原始词不能为空');

    const entries = await getAll();
    expect(entries).toHaveLength(0);
  });

  test('add rejects whitespace-only original', async () => {
    const result = await add({ id: 'id-1', original: '   ', correct: 'something' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('原始词不能为空');
  });

  test('add rejects empty correct', async () => {
    const result = await add({ id: 'id-1', original: 'word', correct: '' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('正确词不能为空');

    const entries = await getAll();
    expect(entries).toHaveLength(0);
  });

  test('add rejects whitespace-only correct', async () => {
    const result = await add({ id: 'id-1', original: 'word', correct: '  ' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('正确词不能为空');
  });

  test('add rejects duplicate original (case-sensitive)', async () => {
    await add({ id: 'id-1', original: 'React', correct: 'React.js' });
    const result = await add({ id: 'id-2', original: 'React', correct: 'ReactJS' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('已存在');

    const entries = await getAll();
    expect(entries).toHaveLength(1);
  });

  test('add allows different case as separate entry', async () => {
    await add({ id: 'id-1', original: 'react', correct: 'React' });
    const result = await add({ id: 'id-2', original: 'React', correct: 'React.js' });
    expect(result.success).toBe(true);

    const entries = await getAll();
    expect(entries).toHaveLength(2);
  });

  test('add trims whitespace from original and correct', async () => {
    const result = await add({ id: 'id-1', original: '  React  ', correct: '  React.js  ' });
    expect(result.success).toBe(true);

    const entries = await getAll();
    expect(entries[0].original).toBe('React');
    expect(entries[0].correct).toBe('React.js');
  });

  // ----- update -----

  test('update succeeds with valid fields', async () => {
    await add({ id: 'id-1', original: 'React', correct: 'React.js' });
    const result = await update('id-1', { correct: 'ReactJS' });
    expect(result.success).toBe(true);

    const entries = await getAll();
    expect(entries[0].correct).toBe('ReactJS');
    expect(entries[0].original).toBe('React');
  });

  test('update can change original field', async () => {
    await add({ id: 'id-1', original: 'React', correct: 'React.js' });
    const result = await update('id-1', { original: 'Vue' });
    expect(result.success).toBe(true);

    const entries = await getAll();
    expect(entries[0].original).toBe('Vue');
  });

  test('update rejects non-existent id', async () => {
    const result = await update('non-existent', { correct: 'something' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('未找到');
  });

  test('update rejects empty original', async () => {
    await add({ id: 'id-1', original: 'React', correct: 'React.js' });
    const result = await update('id-1', { original: '' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('原始词不能为空');

    // Entry should remain unchanged
    const entries = await getAll();
    expect(entries[0].original).toBe('React');
  });

  test('update rejects empty correct', async () => {
    await add({ id: 'id-1', original: 'React', correct: 'React.js' });
    const result = await update('id-1', { correct: '  ' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('正确词不能为空');
  });

  test('update rejects duplicate original against other entries', async () => {
    await add({ id: 'id-1', original: 'React', correct: 'React.js' });
    await add({ id: 'id-2', original: 'Vue', correct: 'Vue.js' });
    const result = await update('id-2', { original: 'React' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('已存在');
  });

  // ----- remove -----

  test('remove succeeds for existing entry', async () => {
    await add({ id: 'id-1', original: 'React', correct: 'React.js' });
    const result = await remove('id-1');
    expect(result.success).toBe(true);

    const entries = await getAll();
    expect(entries).toHaveLength(0);
  });

  test('remove rejects non-existent id', async () => {
    const result = await remove('non-existent');
    expect(result.success).toBe(false);
    expect(result.error).toContain('未找到');
  });

  test('remove only removes the targeted entry', async () => {
    await add({ id: 'id-1', original: 'React', correct: 'React.js' });
    await add({ id: 'id-2', original: 'Vue', correct: 'Vue.js' });
    await remove('id-1');

    const entries = await getAll();
    expect(entries).toHaveLength(1);
    expect(entries[0].id).toBe('id-2');
  });

  // ----- CRUD persistence -----

  test('CRUD operations persist correctly across calls', async () => {
    // Add two entries
    await add({ id: 'id-1', original: 'React', correct: 'React.js' });
    await add({ id: 'id-2', original: 'Vue', correct: 'Vue.js' });
    expect(await getAll()).toHaveLength(2);

    // Update one
    await update('id-1', { correct: 'ReactJS' });
    let entries = await getAll();
    expect(entries.find((e) => e.id === 'id-1')?.correct).toBe('ReactJS');

    // Remove one
    await remove('id-2');
    entries = await getAll();
    expect(entries).toHaveLength(1);
    expect(entries[0].id).toBe('id-1');

    // Add after remove — the removed original should be available again
    const result = await add({ id: 'id-3', original: 'Vue', correct: 'Vue 3' });
    expect(result.success).toBe(true);
    expect(await getAll()).toHaveLength(2);
  });
});

describe('GlossaryManager importBatch & exportAsText', () => {
  let mockStorage: MockStorageAdapter;

  beforeEach(() => {
    mockStorage = new MockStorageAdapter();
    setStorageAdapter(mockStorage);
  });

  // ----- importBatch -----

  test('importBatch imports valid multi-line input', async () => {
    const text = 'React:React.js\nVue:Vue.js\nAngular:Angular Framework';
    const result = await importBatch(text);
    expect(result.imported).toBe(3);
    expect(result.skipped).toBe(0);

    const entries = await getAll();
    expect(entries).toHaveLength(3);
    expect(entries[0].original).toBe('React');
    expect(entries[0].correct).toBe('React.js');
    expect(entries[1].original).toBe('Vue');
    expect(entries[2].original).toBe('Angular');
  });

  test('importBatch skips empty lines', async () => {
    const text = 'React:React.js\n\n\nVue:Vue.js';
    const result = await importBatch(text);
    expect(result.imported).toBe(2);
    expect(result.skipped).toBe(2);

    const entries = await getAll();
    expect(entries).toHaveLength(2);
  });

  test('importBatch skips lines without colon', async () => {
    const text = 'React:React.js\nno-colon-here\nVue:Vue.js';
    const result = await importBatch(text);
    expect(result.imported).toBe(2);
    expect(result.skipped).toBe(1);
  });

  test('importBatch skips duplicate originals', async () => {
    await add({ id: 'id-1', original: 'React', correct: 'React.js' });
    const text = 'React:ReactJS\nVue:Vue.js';
    const result = await importBatch(text);
    expect(result.imported).toBe(1);
    expect(result.skipped).toBe(1);

    const entries = await getAll();
    expect(entries).toHaveLength(2);
    // Original React entry should be unchanged
    expect(entries.find((e) => e.original === 'React')?.correct).toBe('React.js');
  });

  test('importBatch skips entries with empty original or correct', async () => {
    const text = ':React.js\nVue:\n :  \nAngular:Angular Framework';
    const result = await importBatch(text);
    expect(result.imported).toBe(1);
    expect(result.skipped).toBe(3);

    const entries = await getAll();
    expect(entries).toHaveLength(1);
    expect(entries[0].original).toBe('Angular');
  });

  // ----- exportAsText -----

  test('exportAsText returns correct format', async () => {
    await add({ id: 'id-1', original: 'React', correct: 'React.js' });
    await add({ id: 'id-2', original: 'Vue', correct: 'Vue.js' });

    const text = await exportAsText();
    expect(text).toBe('React:React.js\nVue:Vue.js');
  });

  test('exportAsText returns empty string for empty glossary', async () => {
    const text = await exportAsText();
    expect(text).toBe('');
  });

  // ----- Round-trip -----

  test('round-trip: export then import produces equivalent entries', async () => {
    await add({ id: 'id-1', original: 'React', correct: 'React.js' });
    await add({ id: 'id-2', original: 'Vue', correct: 'Vue.js' });
    await add({ id: 'id-3', original: 'Angular', correct: 'Angular Framework' });

    const exported = await exportAsText();

    // Clear storage and re-import
    mockStorage.clear();
    const result = await importBatch(exported);
    expect(result.imported).toBe(3);
    expect(result.skipped).toBe(0);

    const entries = await getAll();
    expect(entries.map((e) => [e.original, e.correct])).toEqual([
      ['React', 'React.js'],
      ['Vue', 'Vue.js'],
      ['Angular', 'Angular Framework'],
    ]);
  });
});
