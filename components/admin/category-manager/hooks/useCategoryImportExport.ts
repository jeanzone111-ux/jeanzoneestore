'use client';

import React from 'react';
import { SHOP_CATEGORY_ID } from '@/lib/config/singleton-ids';
import { Category } from '@/lib/types';
import { createCategorySafe, updateCategorySafe } from '@/lib/services/categories';
import { toast } from 'sonner';

interface UseCategoryImportExportProps {
  categories: Category[];
  setCategories: React.Dispatch<React.SetStateAction<Category[]>>;
  selectedCategoryIds: Set<string>;
  setSelectedCategoryIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  run?: <T>(key: string, task: () => Promise<T>) => Promise<T | undefined>;
}

export function useCategoryImportExport({
  categories,
  setCategories,
  selectedCategoryIds,
  setSelectedCategoryIds,
  run,
}: UseCategoryImportExportProps) {

  const handleExportJSON = () => {
    try {
      const toExport =
        selectedCategoryIds.size > 0
          ? categories.filter((c) => selectedCategoryIds.has(c.id) && c.id !== SHOP_CATEGORY_ID)
          : categories.filter((c) => c.id !== SHOP_CATEGORY_ID);
      if (toExport.length === 0) return toast.error('No categories to export');

      const exportData = toExport.map((c) => ({
        name: c.name,
        slug: c.slug,
        description: c.description || null,
        image_url: c.image_url || null,
        sort_order: c.sort_order,
        active: c.active,
      }));

      const dataStr = JSON.stringify(exportData, null, 2);
      const dataBlob = new Blob([dataStr], { type: 'application/json' });
      const url = URL.createObjectURL(dataBlob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `categories-${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      setSelectedCategoryIds(new Set());
      toast.success('Categories exported successfully.');
    } catch {
      toast.error('Failed to export categories');
    }
  };

  const handleImportJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    const processImport = async (event: ProgressEvent<FileReader>) => {
      try {
        const json = JSON.parse(event.target?.result as string);
        if (!Array.isArray(json)) return toast.error('Invalid format. Must be a JSON array.');

        let imported = 0,
          updated = 0;
        const newCategories = [...categories];
        toast.info('Importing categories, please wait...');

        for (const item of json) {
          if (!item.name || !item.slug) continue;
          if (item.slug.toLowerCase() === 'shop') continue;
          const existing = newCategories.find((c) => c.slug.toLowerCase() === item.slug.toLowerCase());

          const payload = {
            name: item.name,
            slug: item.slug,
            description: item.description || undefined,
            image_url: item.image_url ?? item.imageUrl ?? undefined,
            sort_order: item.sort_order ?? item.sortOrder ?? 0,
            active: item.active ?? true,
          };

          if (existing) {
            const result = await updateCategorySafe(existing.id, payload);
            if (!result.success) throw new Error(result.error);
            const idx = newCategories.findIndex((c) => c.id === existing.id);
            if (idx !== -1) newCategories[idx] = result.data;
            updated++;
          } else {
            const result = await createCategorySafe(payload);
            if (!result.success) throw new Error(result.error);
            newCategories.push(result.data);
            imported++;
          }
        }
        setCategories(newCategories);
        toast.success(`Import complete: ${imported} created, ${updated} updated.`);
      } catch {
        toast.error('Failed to parse and import JSON file.');
      }
    };
    reader.onload = (event) => {
      if (!event) return;
      if (run) {
        void run('import', () => processImport(event));
      } else {
        void processImport(event);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return {
    handleExportJSON,
    handleImportJSON,
  };
}
