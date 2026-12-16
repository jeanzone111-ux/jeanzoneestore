'use client';

import React, { useState } from 'react';
import { Trash2 } from '@/components/common/Icons';
import { useRouter } from 'next/navigation';
import { deleteProduct } from '@/lib/services/products/trash';
import { useConfirm } from '@/components/admin/shared/AdminConfirmProvider';
import { Button } from '@/components/common/Button';
import { toast } from 'sonner';

interface TrashProductButtonProps {
  productId: string;
  onSuccess?: () => void;
}

export default function TrashProductButton({ productId, onSuccess }: TrashProductButtonProps) {
  const router = useRouter();
  const { confirm } = useConfirm();
  const [isDeleting, setIsDeleting] = useState(false);

  const handleTrash = async () => {
    if (isDeleting) return;
    const confirmed = await confirm({
      title: 'Move to Trash',
      message: 'Are you sure you want to move this product to Trash?',
      variant: 'danger',
      confirmText: 'Move to Trash'
    });
    if (!confirmed) return;
    setIsDeleting(true);
    try {
      await deleteProduct(productId);
      toast.success('Product moved to Trash');
      router.push('/admin/products');
      router.refresh();
    } catch {
      toast.error('Failed to move product to Trash');
    } finally {
      setIsDeleting(false);
    }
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
    >
      {isDeleting ? 'Moving…' : 'Move to Trash'}
    </Button>
  );
}
