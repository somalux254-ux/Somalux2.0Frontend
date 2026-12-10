import { supabase } from '../Books/supabaseClient';
import { mergeBookCategories, isSyntheticCategoryId } from './defaultBookCategories';

export async function fetchCategories() {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem('categories_cache_v2');
  }
  const pageSize = 500;
  const rows = [];
  let totalCount = null;
  let from = 0;

  while (totalCount === null || from < totalCount) {
    const { data, error, count } = await supabase
      .from('categories')
      .select('id, name, description', { count: 'exact' })
      .order('name')
      .range(from, from + pageSize - 1);
    if (error) throw error;

    const page = data || [];
    if (totalCount === null) totalCount = count ?? null;
    if (!page.length) break;
    rows.push(...page);
    from += page.length;
    if (totalCount === null && page.length < pageSize) break;
  }

  return mergeBookCategories(rows);
}

export async function updateCategory(id, values) {
  if (!id || isSyntheticCategoryId(id)) {
    throw new Error('This default category cannot be edited from the admin dashboard. Seed it into the database first.');
  }
  const { data, error } = await supabase.from('categories').update(values).eq('id', id).select().maybeSingle();
  if (error) throw error;
  return data;
}

export async function deleteCategory(id) {
  if (!id || isSyntheticCategoryId(id)) {
    throw new Error('This default category cannot be deleted from the admin dashboard. Seed it into the database first.');
  }
  const { error } = await supabase.from('categories').delete().eq('id', id);
  if (error) throw error;
}

export async function createCategory(values) {
  const { data, error } = await supabase.from('categories').insert(values).select().maybeSingle();
  if (error) throw error;
  return data;
}