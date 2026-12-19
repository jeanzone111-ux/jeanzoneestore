'use client';

import { createClient } from '@/lib/supabase/client';
import { logDbError } from '@/lib/utils/dbErrorHandler';
import { useConfirm } from '@/components/admin/shared/AdminConfirmProvider';
import { toast } from 'sonner';
import JSZip from 'jszip';
import type { MediaItem } from './useMediaManagerData';
import type { useSingleFlightAction } from '@/lib/hooks/useSingleFlightAction';

type SingleFlight = ReturnType<typeof useSingleFlightAction>;

export function useMediaActions(
  action: SingleFlight,
  fetchMedia: () => Promise<void>,
  loadUsageCrossReferences: () => Promise<void>
) {
  const { confirm } = useConfirm();
  const isDownloadingZip = action.isPending('zip');
  const isBulkDeleting = action.isPending('bulk-delete') || action.isPending('bulk-delete-unused');

  const handleDelete = async (
    id: string,
    url: string,
    setSelectedIds: React.Dispatch<React.SetStateAction<string[]>>,
    setCleanerUnusedSelected: React.Dispatch<React.SetStateAction<Set<string>>>,
    setCleanerUsedSelected: React.Dispatch<React.SetStateAction<Set<string>>>
  ) => {
    await action.run(`delete:${id}`, async () => {
      const confirmed = await confirm({
        title: 'Move to Trash',
        message: 'Are you sure you want to move this media file to Trash?',
        variant: 'danger',
        confirmText: 'Move to Trash',
      });
      if (!confirmed) return;
      try {
        const supabase = createClient();
        const { error: dbError } = await supabase
          .from('media_library')
          .update({ deleted_at: new Date().toISOString() })
          .eq('id', id);
        if (dbError) throw dbError;

        toast.success('Media file moved to Trash');
        fetchMedia();
        loadUsageCrossReferences();
        setSelectedIds((prev) => prev.filter((sid) => sid !== id));
        setCleanerUnusedSelected((prev) => {
          const n = new Set(prev);
          n.delete(id);
          return n;
        });
        setCleanerUsedSelected((prev) => {
          const n = new Set(prev);
          n.delete(id);
          return n;
        });
      } catch (err: unknown) {
        logDbError(
          {
            file: 'components/admin/MediaManager.tsx',
            functionName: 'handleDelete',
            table: 'media_library',
            action: 'UPDATE',
          },
          err
        );
        toast.error(`Failed to move to Trash: ${err instanceof Error ? err.message : String(err)}`);
      }
    });
  };

  const handleBulkDeleteUnused = async (
    cleanerUnusedSelected: Set<string>,
    setCleanerUnusedSelected: React.Dispatch<React.SetStateAction<Set<string>>>
  ) => {
    if (cleanerUnusedSelected.size === 0) {
      toast.warning('No unused files selected.');
      return;
    }
    await action.run('bulk-delete-unused', async () => {
      const confirmed = await confirm({
        title: 'Move to Trash',
        message: `Move ${cleanerUnusedSelected.size} unused file(s) to Trash?`,
        variant: 'danger',
        confirmText: 'Move to Trash',
      });
      if (!confirmed) return;
      try {
        const toastId = toast.loading(`Moving ${cleanerUnusedSelected.size} file(s) to Trash...`);
        const supabase = createClient();
        const idsToDelete = Array.from(cleanerUnusedSelected);
        const deletedAt = new Date().toISOString();
        const CHUNK = 50;
        for (let i = 0; i < idsToDelete.length; i += CHUNK) {
          const chunk = idsToDelete.slice(i, i + CHUNK);
          const { error: dbError } = await supabase
            .from('media_library')
            .update({ deleted_at: deletedAt })
            .in('id', chunk);
          if (dbError) throw dbError;
        }

        toast.success(`${idsToDelete.length} file(s) moved to Trash.`, { id: toastId });
        setCleanerUnusedSelected(new Set());
        fetchMedia();
        loadUsageCrossReferences();
      } catch (err: unknown) {
        logDbError(
          {
            file: 'components/admin/MediaManager.tsx',
            functionName: 'handleBulkDeleteUnused',
            table: 'media_library',
            action: 'UPDATE',
          },
          err
        );
        toast.error(`Bulk move to Trash failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    });
  };

  const handleBulkDelete = async (
    selectedIds: string[],
    setSelectedIds: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    if (selectedIds.length === 0) {
      toast.warning('No files selected.');
      return;
    }
    await action.run('bulk-delete', async () => {
      const confirmed = await confirm({
        title: 'Move to Trash',
        message: `Move ${selectedIds.length} file(s) to Trash?`,
        variant: 'danger',
        confirmText: 'Move to Trash',
      });
      if (!confirmed) return;
      try {
        const toastId = toast.loading(`Moving ${selectedIds.length} file(s) to Trash...`);
        const supabase = createClient();
        const deletedAt = new Date().toISOString();
        const CHUNK = 50;
        for (let i = 0; i < selectedIds.length; i += CHUNK) {
          const chunk = selectedIds.slice(i, i + CHUNK);
          const { error: dbError } = await supabase
            .from('media_library')
            .update({ deleted_at: deletedAt })
            .in('id', chunk);
          if (dbError) throw dbError;
        }

        toast.success(`${selectedIds.length} file(s) moved to Trash.`, { id: toastId });
        setSelectedIds([]);
        fetchMedia();
        loadUsageCrossReferences();
      } catch (err: unknown) {
        logDbError(
          {
            file: 'components/admin/MediaManager.tsx',
            functionName: 'handleBulkDelete',
            table: 'media_library',
            action: 'UPDATE',
          },
          err
        );
        toast.error(`Bulk move to Trash failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    });
  };

  const downloadAsZip = async (ids: Set<string>, zipName: string, media: MediaItem[]) => {
    if (ids.size === 0) {
      toast.warning('No files selected to download.');
      return;
    }
    const items = media.filter((m) => ids.has(m.id));
    if (items.length === 0) {
      toast.warning('Selected files not found.');
      return;
    }

    await action.run('zip', async () => {
      try {
        const toastId = toast.loading(`Preparing ZIP with ${items.length} file(s)...`);

        const zip = new JSZip();
        const folder = zip.folder(zipName) ?? zip;

        await Promise.all(
          items.map(async (item) => {
            try {
              const response = await fetch(item.file_url, { mode: 'cors' });
              if (!response.ok) throw new Error(`HTTP ${response.status}`);
              const blob = await response.blob();
              const filename = item.original_filename || item.file_url.split('/').pop() || item.id;
              folder.file(filename, blob);
            } catch (err) {
              console.warn(`[ZIP] Skipped ${item.original_filename}:`, err);
            }
          })
        );

        const zipBlob = await zip.generateAsync({
          type: 'blob',
          compression: 'DEFLATE',
          compressionOptions: { level: 6 },
        });
        const url = URL.createObjectURL(zipBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${zipName}.zip`;
        a.click();
        URL.revokeObjectURL(url);

        toast.success(`Downloaded ${items.length} file(s) as ${zipName}.zip`, { id: toastId });
      } catch (err: unknown) {
        toast.error(`ZIP download failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    });
  };

  return {
    isDownloadingZip,
    isBulkDeleting,
    handleDelete,
    handleBulkDeleteUnused,
    handleBulkDelete,
    downloadAsZip,
  };
}
