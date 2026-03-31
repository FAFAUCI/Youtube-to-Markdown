import { GlossaryEntry } from './types';

// =========================================================
// Storage Adapter Abstraction
// =========================================================

export interface StorageAdapter {
  get(key: string): Promise<any>;
  set(key: string, value: any): Promise<void>;
}

/** Default adapter using chrome.storage.local */
export class ChromeStorageAdapter implements StorageAdapter {
  async get(key: string): Promise<any> {
    const result = await chrome.storage.local.get(key);
    return result[key];
  }

  async set(key: string, value: any): Promise<void> {
    await chrome.storage.local.set({ [key]: value });
  }
}

// =========================================================
// Constants
// =========================================================

const GLOSSARY_KEY = 'glossary';

// =========================================================
// Glossary Manager
// =========================================================

let storage: StorageAdapter = new ChromeStorageAdapter();

/** Replace the storage adapter (useful for testing) */
export function setStorageAdapter(adapter: StorageAdapter): void {
  storage = adapter;
}

/** Generate a simple UUID v4 */
function generateId(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** Get all glossary entries */
export async function getAll(): Promise<GlossaryEntry[]> {
  const data = await storage.get(GLOSSARY_KEY);
  return Array.isArray(data) ? data : [];
}

/** Add a new glossary entry */
export async function add(
  entry: GlossaryEntry
): Promise<{ success: boolean; error?: string }> {
  const original = entry.original?.trim();
  const correct = entry.correct?.trim();

  if (!original) {
    return { success: false, error: '原始词不能为空' };
  }
  if (!correct) {
    return { success: false, error: '正确词不能为空' };
  }

  const entries = await getAll();

  if (entries.some((e) => e.original === original)) {
    return { success: false, error: `原始词"${original}"已存在` };
  }

  const newEntry: GlossaryEntry = {
    id: entry.id || generateId(),
    original,
    correct,
  };

  entries.push(newEntry);
  await storage.set(GLOSSARY_KEY, entries);
  return { success: true };
}

/** Update an existing glossary entry by id */
export async function update(
  id: string,
  fields: Partial<GlossaryEntry>
): Promise<{ success: boolean; error?: string }> {
  const entries = await getAll();
  const index = entries.findIndex((e) => e.id === id);

  if (index === -1) {
    return { success: false, error: `未找到 id 为"${id}"的词条` };
  }

  const updated = { ...entries[index] };

  if (fields.original !== undefined) {
    const trimmed = fields.original.trim();
    if (!trimmed) {
      return { success: false, error: '原始词不能为空' };
    }
    // Check duplicate against other entries (not self)
    if (entries.some((e, i) => i !== index && e.original === trimmed)) {
      return { success: false, error: `原始词"${trimmed}"已存在` };
    }
    updated.original = trimmed;
  }

  if (fields.correct !== undefined) {
    const trimmed = fields.correct.trim();
    if (!trimmed) {
      return { success: false, error: '正确词不能为空' };
    }
    updated.correct = trimmed;
  }

  entries[index] = updated;
  await storage.set(GLOSSARY_KEY, entries);
  return { success: true };
}

/** Remove a glossary entry by id */
export async function remove(
  id: string
): Promise<{ success: boolean; error?: string }> {
  const entries = await getAll();
  const index = entries.findIndex((e) => e.id === id);

  if (index === -1) {
    return { success: false, error: `未找到 id 为"${id}"的词条` };
  }

  entries.splice(index, 1);
  await storage.set(GLOSSARY_KEY, entries);
  return { success: true };
}

/** Batch import glossary entries from text (one "original:correct" per line) */
export async function importBatch(
  text: string
): Promise<{ imported: number; skipped: number }> {
  const lines = text.split('\n');
  const entries = await getAll();
  let imported = 0;
  let skipped = 0;

  for (const line of lines) {
    const trimmedLine = line.trim();
    if (!trimmedLine) {
      skipped++;
      continue;
    }

    const colonIndex = trimmedLine.indexOf(':');
    if (colonIndex === -1) {
      skipped++;
      continue;
    }

    const original = trimmedLine.slice(0, colonIndex).trim();
    const correct = trimmedLine.slice(colonIndex + 1).trim();

    if (!original || !correct) {
      skipped++;
      continue;
    }

    if (entries.some((e) => e.original === original)) {
      skipped++;
      continue;
    }

    entries.push({ id: generateId(), original, correct });
    imported++;
  }

  await storage.set(GLOSSARY_KEY, entries);
  return { imported, skipped };
}

/** Export all glossary entries as text (one "original:correct" per line) */
export async function exportAsText(): Promise<string> {
  const entries = await getAll();
  return entries.map((e) => `${e.original}:${e.correct}`).join('\n');
}
