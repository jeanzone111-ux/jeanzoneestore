'use server';

import { Category } from '@/lib/types';
import { SHOP_CATEGORY_ID } from '@/lib/config/singleton-ids';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { revalidateCategory, revalidateTagSafe, revalidateAfterResponse } from '@/lib/revalidate';
import { mapCategory } from './types';
import { safeAction } from '@/lib/utils/serverAction';

export const createCategory = async (category: Omit<Category, 'id' | 'created_at' | 'updated_at'>): Promise<Category> => {
  try {
    const supabase = supabaseAdmin;
    const { data, error } = await supabase
      .from('categories')
      .insert({
        name: category.name,
        slug: category.slug,
        description: category.description ? category.description.trim() : null,
        image_url: category.image_url ? category.image_url.trim() : null,
        sort_order: category.sort_order,
        active: category.active
      })
      .select('*')
      .single();

    if (error) throw error;
    const mapped = mapCategory(data);
    revalidateTagSafe('categories');
    await revalidateAfterResponse(() => revalidateCategory(mapped.slug));
    return mapped;
  } catch (error) {
    console.error('[categories] createCategory failed:', error);
    throw error;
  }
};

export const updateCategory = async (id: string, category: Partial<Category>): Promise<Category> => {
  try {
    const supabase = supabaseAdmin;
    const updatePayload: Record<string, string | number | boolean | null | undefined> = {};
    if (category.name !== undefined) updatePayload.name = category.name;
    if (category.slug !== undefined) updatePayload.slug = category.slug;
    if (category.description !== undefined) updatePayload.description = category.description ? category.description.trim() : null;
    if (category.image_url !== undefined) updatePayload.image_url = category.image_url ? category.image_url.trim() : null;
    if (category.sort_order !== undefined) updatePayload.sort_order = category.sort_order;
    if (category.active !== undefined) updatePayload.active = category.active;
    if (category.active_sort_preference !== undefined) updatePayload.active_sort_preference = category.active_sort_preference;

    const { data, error } = await supabase
      .from('categories')
      .update(updatePayload)
      .eq('id', id)
      .select('*')
      .single();

    if (error) throw error;
    const mapped = mapCategory(data);
    revalidateTagSafe('categories');
    await revalidateAfterResponse(() => revalidateCategory(mapped.slug));
    return mapped;
  } catch (error) {
    console.error('[categories] updateCategory failed:', error);
    throw error;
  }
};

export const deleteCategory = async (id: string): Promise<void> => {
  try {
    if (id === SHOP_CATEGORY_ID) {
      throw new Error('The system "All Products" category cannot be deleted.');
    }

    const supabase = supabaseAdmin;
    const { data: catData } = await supabase
      .from('categories')
      .select('slug')
      .eq('id', id)
      .single();

    const { error } = await supabase
      .from('categories')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);

    if (error) throw error;
    
    revalidateTagSafe('categories');
    if (catData?.slug) {
      await revalidateAfterResponse(() => revalidateCategory(catData.slug, 'DELETED'));
    }
  } catch (error) {
    console.error('[categories] deleteCategory failed:', error);
    throw error;
  }
};

export const restoreCategory = async (id: string): Promise<void> => {
  try {
    const supabase = supabaseAdmin;
    
    const { data: catData } = await supabase
      .from('categories')
      .select('slug')
      .eq('id', id)
      .single();

    const { error } = await supabase
      .from('categories')
      .update({ deleted_at: null })
      .eq('id', id);

    if (error) throw error;

    revalidateTagSafe('categories');
    if (catData?.slug) {
      await revalidateAfterResponse(() => revalidateCategory(catData.slug));
    }
  } catch (error) {
    console.error('[categories] restoreCategory failed:', error);
    throw error;
  }
};

export const hardDeleteCategory = async (id: string): Promise<void> => {
  try {
    const supabase = supabaseAdmin;
    const { error } = await supabase
      .from('categories')
      .delete()
      .eq('id', id);

    if (error) throw error;
    revalidateTagSafe('categories');
  } catch (error) {
    console.error('[categories] hardDeleteCategory failed:', error);
    throw error;
  }
};

export const createCategorySafe = async (...args: Parameters<typeof createCategory>) => safeAction(createCategory(...args));
export const updateCategorySafe = async (...args: Parameters<typeof updateCategory>) => safeAction(updateCategory(...args));
export const deleteCategorySafe = async (...args: Parameters<typeof deleteCategory>) => safeAction(deleteCategory(...args));
