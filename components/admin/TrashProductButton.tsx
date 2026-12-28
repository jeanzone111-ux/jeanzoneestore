'use client';

import React from 'react';
import { Trash2 } from '@/components/common/Icons';
import { useRouter } from 'next/navigation';
import { deleteProduct } from '@/lib/services/products/trash';
import { useConfirm } from '@/components/admin/shared/AdminConfirmProvider';
import { Button } from '@/components/common/Button';
import { toast } from 'sonner';
import { useSingleFlightAction } from '@/lib/hooks/useSingleFlightAction';

interface TrashProductButtonProps {
  productId: string;
  onSuccess?: () => void;
}

export default function TrashProductButton({ productId, onSuccess }: TrashProductButtonProps) {
  const router = useRouter();
  const { confirm } = useConfirm();
  const { isBusy: isDeleting, run } = useSingleFlightAction();

  const handleTrash = async () => {
    await run('trash-product', async () => {
      const confirmed = await confirm({
        title: 'Move to Trash',
        message: 'Are you sure you want to move this product to Trash?',
        variant: 'danger',
        confirmText: 'Move to Trash'
      });
      if (!confirmed) return;
      try {
        await deleteProduct(productId);
        toast.success('Product moved to Trash');
        onSuccess?.();
        router.push('/admin/products');
        router.refresh();
      } catch {
        toast.error('Failed to move product to Trash');
      }
    });
  };

  return (
    <Button
      type="button"
      variant="danger"
      size="sm"
      isLoading={isDeleting}
      disabled={isDeleting}
      onClick={handleTrash}
      leftIcon={<Trash2 className="h-4 w-4" />}
      className="!h-9 !rounded-xl !px-3.5 !text-xs whitespace-nowrap"
    >
      {isDeleting ? 'Moving…' : 'Move to Trash'}
    </Button>
  );
}
