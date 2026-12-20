import { supabase } from '../Books/supabaseClient';

export async function seedDefaultCategories() {
  const { data, error } = await supabase
    .from('categories')
    .select('id, name')
    .order('name');

  if (error) throw error;
  return { inserted: 0, total: (data || []).length };
}

export default seedDefaultCategories;
