'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ChevronLeft, Loader2 } from '@/components/common/Icons';
import { useConfirm } from '@/components/admin/shared/AdminConfirmProvider';
import { toast } from 'sonner';
import ToggleSwitch from '@/components/common/ToggleSwitch';
import { useSingleFlightAction } from '@/lib/hooks/useSingleFlightAction';

import {
  EmailTemplate,
  VARIABLES_BY_TYPE,
  TemplateEditorForm,
  TemplateVariablesSidebar,
  EmailPreviewModal,
} from '../components';

export default function TemplateEditorPage() {
  const params = useParams();
  const router = useRouter();
  const { confirm } = useConfirm();
  const emailType = params.type as string;

  const [template, setTemplate] = useState<EmailTemplate | null>(null);
  const [loading, setLoading] = useState(true);
  const { pendingKey, isBusy, isPending, run } = useSingleFlightAction();
  const saving = isBusy && !isPending('send-test');
  const sendingTest = isPending('send-test');

  // Form states
  const [enabled, setEnabled] = useState(true);
  const [subject, setSubject] = useState('');
  const [mode, setMode] = useState<'default' | 'custom'>('default');
  const [customHtml, setCustomHtml] = useState('');

  // Preview state
  const [previewContent, setPreviewContent] = useState<{ subject: string; html: string } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [showPreviewModal, setShowPreviewModal] = useState(false);

  useEffect(() => {
    fetchTemplate();
  }, [emailType]);

  const fetchTemplate = async () => {
    try {
      setLoading(true);
      const res = await fetch(`/api/email-templates/${emailType}`);
      const data = await res.json();
      if (data.success && data.template) {
        const t = data.template;
        const html = t.custom_html || t.customHtml || '';
        setTemplate(t);
        setEnabled(t.enabled ?? true);
        setSubject(t.subject || '');
        setCustomHtml(html);
        setMode(html ? 'custom' : 'default');
      } else {
        toast.error('Failed to load template details');
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Error occurred while loading template');
    } finally {
      setLoading(false);
    }
  };

  const insertVariable = (variable: string) => {
    const textarea = document.getElementById('html-textarea') as HTMLTextAreaElement;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const text = textarea.value;
    const placeholder = `{{${variable}}}`;
    const newText = text.substring(0, start) + placeholder + text.substring(end);
    setCustomHtml(newText);
    
    // Restore focus and cursor position
    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + placeholder.length, start + placeholder.length);
    }, 0);
  };

  const handleSave = async () => {
    await run('save', async () => {
      try {
        const htmlPayload = mode === 'custom' ? customHtml : null;
        const payload = {
          subject,
          enabled,
          customHtml: htmlPayload,
          custom_html: htmlPayload
        };

        const res = await fetch(`/api/email-templates/${emailType}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        const data = await res.json();
        if (data.success) {
          toast.success('Template saved successfully!');
          setTemplate(data.template);
        } else {
          toast.error(data.error || 'Failed to save template');
        }
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : 'Error saving template');
      }
    });
  };

  const handleReset = async () => {
    await run('reset', async () => {
      const confirmed = await confirm({
        title: 'Reset Template',
        message: 'This will discard your custom HTML template and use the built-in design. Continue?',
        variant: 'warning',
        confirmText: 'Discard'
      });
      if (!confirmed) return;

      try {
        const res = await fetch(`/api/email-templates/${emailType}?action=reset`, {
          method: 'POST'
        });
        const data = await res.json();
        if (data.success) {
          toast.success('Template reset to default successfully');
          setTemplate(data.template);
          if (data.template?.subject) {
            setSubject(data.template.subject);
          }
          setCustomHtml('');
          setMode('default');
        } else {
          toast.error(data.error || 'Failed to reset template');
        }
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : 'Error resetting template');
      }
    });
  };

  const handleLoadDefaultHtml = async () => {
    await run('load-default', async () => {
      try {
        const res = await fetch(`/api/email-templates/${emailType}?action=default-html`);
        const data = await res.json();
        if (data.success && data.defaultHtml) {
          setCustomHtml(data.defaultHtml);
          setMode('custom');
          toast.success('Default template HTML loaded into editor');
        } else {
          toast.error(data.error || 'Failed to load default template HTML');
        }
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : 'Error loading default HTML');
      }
    });
  };

  const handleOpenPreview = async () => {
    await run('preview', async () => {
      setShowPreviewModal(true);
      setPreviewContent(null);
      setPreviewLoading(true);
      try {
        const htmlPayload = mode === 'custom' ? customHtml : null;
        const res = await fetch(`/api/email-templates/${emailType}/preview`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            subject,
            customHtml: htmlPayload,
            custom_html: htmlPayload,
            isDefaultMode: mode === 'default'
          })
        });
        const data = await res.json();
        if (data.success) {
          setPreviewContent({ subject: data.subject, html: data.html });
        } else {
          toast.error(data.error || 'Failed to load preview');
          setShowPreviewModal(false);
        }
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : 'Failed to load preview');
        setShowPreviewModal(false);
      } finally {
        setPreviewLoading(false);
      }
    });
  };

  const handleSendTest = async () => {
    await run('send-test', async () => {
      try {
        const htmlPayload = mode === 'custom' ? customHtml : null;
        const res = await fetch(`/api/email-templates/${emailType}/send-test`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            subject,
            customHtml: htmlPayload,
            custom_html: htmlPayload,
            isDefaultMode: mode === 'default'
          })
        });
        const data = await res.json();
        if (data.success) {
          toast.success(data.message || 'Test email dispatched successfully!');
        } else {
          toast.error(data.error || 'Failed to send test email');
        }
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : 'Failed to send test email');
      }
    });
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] space-y-4">
        <Loader2 className="h-8 w-8 animate-spin text-[#e94560]" />
        <p className="text-xs text-gray-500 font-bold">Loading template customizer...</p>
      </div>
    );
  }

  if (!template) {
    return (
      <div className="text-center py-12 max-w-5xl">
        <h2 className="text-sm font-bold text-red-[#e94560]">Template Not Found</h2>
        <Link href="/admin/settings/email/templates" className="mt-4 inline-block text-xs font-bold text-[#e94560] hover:underline">
          Return to templates list
        </Link>
      </div>
    );
  }

  const availableVars = VARIABLES_BY_TYPE[emailType] || [];

  return (
    <div className="space-y-6 max-w-5xl pb-16">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/admin/settings/email/templates" className="p-2 bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-gray-800 rounded-xl hover:bg-gray-100 dark:hover:bg-white/10 transition-colors">
            <ChevronLeft className="h-4 w-4 text-gray-500 dark:text-gray-400" />
          </Link>
          <div>
            <h1 className="text-xl font-bold text-gray-900 dark:text-white">Edit: {template.label}</h1>
            <p className="text-xs text-gray-500 dark:text-gray-400 font-semibold">{template.description}</p>
          </div>
        </div>
        
        {/* Toggle Enable at Top */}
        <div className="flex items-center gap-3 bg-white dark:bg-[#16162a] border border-gray-200 dark:border-gray-800 px-4 py-2 rounded-xl transition-colors">
          <span className="text-xs font-bold text-gray-750 dark:text-gray-300">Enabled</span>
          <ToggleSwitch
            checked={enabled}
            onChange={() => setEnabled(!enabled)}
            disabled={isBusy}
            ariaLabel={enabled ? 'Disable email template' : 'Enable email template'}
            activeClassName="bg-[#10b981]"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <TemplateEditorForm
          subject={subject}
          setSubject={setSubject}
          mode={mode}
          setMode={setMode}
          customHtml={customHtml}
          setCustomHtml={setCustomHtml}
          template={template}
          handleReset={handleReset}
          handleLoadDefaultHtml={handleLoadDefaultHtml}
          pendingKey={pendingKey}
          isBusy={isBusy}
          isPending={isPending}
        />

        <TemplateVariablesSidebar
          availableVars={availableVars}
          mode={mode}
          insertVariable={insertVariable}
          handleOpenPreview={handleOpenPreview}
          handleSendTest={handleSendTest}
          sendingTest={sendingTest}
          handleSave={handleSave}
          saving={saving}
          pendingKey={pendingKey}
          isBusy={isBusy}
          isPending={isPending}
        />
      </div>

      <EmailPreviewModal
        showPreviewModal={showPreviewModal}
        setShowPreviewModal={setShowPreviewModal}
        template={template}
        previewContent={previewContent}
        previewLoading={previewLoading}
        sendingTest={sendingTest}
        handleSendTest={handleSendTest}
      />
    </div>
  );
}
