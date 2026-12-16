'use client';

import React, { useEffect, useState } from 'react';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/common/Button';

interface PromptDialogProps {
  open: boolean;
  title: string;
  label?: string;
  placeholder?: string;
  defaultValue?: string;
  confirmLabel?: string;
  onClose: () => void;
  onSubmit: (value: string) => void;
}

/**
 * Shared single-line text prompt dialog (STRICT UI RULES: native prompt() banned).
 * Replaces window.prompt() calls with the one shared Modal + Button primitive.
 */
export default function PromptDialog({
  open,
  title,
  label,
  placeholder,
  defaultValue = '',
  confirmLabel = 'Save',
  onClose,
  onSubmit,
}: PromptDialogProps) {
  const [value, setValue] = useState(defaultValue);

  useEffect(() => {
    if (open) setValue(defaultValue);
  }, [open, defaultValue]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) return;
    onSubmit(trimmed);
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title={title} size="sm">
      <form onSubmit={submit} className="space-y-4">
        {label && <label className="field-label" htmlFor="shared-prompt-input">{label}</label>}
        <input
          id="shared-prompt-input"
          type="text"
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={placeholder}
          className="field-input"
        />
        <div className="flex items-center justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={!value.trim()}>{confirmLabel}</Button>
        </div>
      </form>
    </Modal>
  );
}
