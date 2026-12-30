'use client';

import React, { useEffect, useState, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { AssistantConfig } from '@/lib/types';
import { useSettings } from '@/lib/hooks/useSettings';
import { updateSettingsSafe } from '@/lib/services/settings/mutations';
import {
  resolveAssistantConfig,
  DEFAULT_SYNONYMS,
} from '@/lib/ai/assistant-defaults';
import { getModelAvailabilityWarning } from '@/lib/ai/assistant-model-guard';
import { PROVIDERS, TEXT_MODELS } from '@/components/admin/settings/ai/aiModelsData';
import AssistantLivePreview from './components/AssistantLivePreview';
import AssistantSpotlightPicker from './components/AssistantSpotlightPicker';
import AssistantImprovePanel from './components/AssistantImprovePanel';
import BrainImportPreviewModal from './components/BrainImportPreviewModal';
import {
  computeBrainImportDiff,
  type BrainImportDiff,
  type DiffItem,
} from '@/lib/ai/assistant-intent-guard';
import {
  Sparkles,
  Save,
  Loader2,
  Plus,
  Trash2,
  Edit2,
  X,
  Check,
  AlertCircle,
  ExternalLink,
  RefreshCw,
} from '@/components/common/Icons';
import { Download, Upload, Copy, Play, FileSpreadsheet } from 'lucide-react';
import { toast } from 'sonner';

type AdminTab = 'look' | 'behaviour' | 'data' | 'model' | 'training' | 'improve' | 'chats' | 'reports';

interface TrainingItem {
  id: string;
  kind: 'instruction' | 'qa' | 'synonym' | 'test_case';
  title: string;
  input_text: string;
  output_text: string;
  active: boolean;
}

interface ChatSessionRow {
  id: string;
  visitor_id: string;
  page_path?: string;
  customer_name?: string;
  customer_phone?: string;
  handoff_triggered: boolean;
  converted_order_id?: string;
  add_to_cart_count: number;
  created_at: string;
  updated_at: string;
}

interface ChatMessageRow {
  id: string;
  role: string;
  content: string;
  feedback?: 'up' | 'down' | null;
  marked_wrong?: boolean;
  provider?: string;
  model?: string;
  created_at: string;
}

function AdminAIAssistantInner() {
  const { settings, loading } = useSettings();
  const [activeTab, setActiveTab] = useState<AdminTab>('look');
  const [draft, setDraft] = useState<AssistantConfig>({});
  const [saving, setSaving] = useState(false);

  // Training state
  const [trainingItems, setTrainingItems] = useState<TrainingItem[]>([]);
  const [trainingLoading, setTrainingLoading] = useState(false);
  const [newKind, setNewKind] = useState<TrainingItem['kind']>('synonym');
  const [newInput, setNewInput] = useState('');
  const [newOutput, setNewOutput] = useState('');
  const [addingTraining, setAddingTraining] = useState(false);
  const [editingTrainingId, setEditingTrainingId] = useState<string | null>(null);
  const [editTrainingInput, setEditTrainingInput] = useState('');
  const [editTrainingOutput, setEditTrainingOutput] = useState('');
  const [savingTrainingEdit, setSavingTrainingEdit] = useState(false);
  const [isDraggingJson, setIsDraggingJson] = useState(false);
  const [importingPack, setImportingPack] = useState(false);
  const [importMode, setImportMode] = useState<'replace' | 'merge' | 'append'>('replace');
  const [pendingImport, setPendingImport] = useState<{
    fileName: string;
    parsed: Record<string, unknown>;
    diff: BrainImportDiff;
  } | null>(null);
  const [clearingTraining, setClearingTraining] = useState(false);
  const [confirmClearArmed, setConfirmClearArmed] = useState(false);
  const [copyingClaudePrompt, setCopyingClaudePrompt] = useState(false);
  const [brainVersions, setBrainVersions] = useState<
    Array<{ id: string; version_number: number; label: string; created_at: string; item_count: number }>
  >([]);
  const [savingSnapshot, setSavingSnapshot] = useState(false);
  const [restoringVersionId, setRestoringVersionId] = useState<string | null>(null);
  const [syncingSheet, setSyncingSheet] = useState(false);
  const [runningTests, setRunningTests] = useState(false);
  const [testSuiteResults, setTestSuiteResults] = useState<
    Array<{
      label: string;
      prompt: string;
      passed: boolean;
      ms: number;
      productsCount: number;
      reply: string;
      suggestion?: string;
    }>
  >([]);
  const [brainLoading, setBrainLoading] = useState(false);
  const [brainProfile, setBrainProfile] = useState<{
    categories: string[];
    availableSeasons: string[];
    dominantSeason?: string | null;
    topSizes: string[];
    allSizes: string[];
    topColors: string[];
    brandsOrTitleTokens?: string[];
    materialsOrSpecs?: string[];
    minPrice: number;
    maxPrice: number;
    saleCount: number;
    activeProductCount: number;
  } | null>(null);

  // Chats & Reports state
  const [sessions, setSessions] = useState<ChatSessionRow[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [sessionMessages, setSessionMessages] = useState<ChatMessageRow[]>([]);
  const [stats, setStats] = useState({
    totalChats: 0,
    uniqueVisitors: 0,
    productsRecommended: 0,
    addToCarts: 0,
    ordersFromChat: 0,
    whatsappHandoffs: 0,
    thumbsUp: 0,
    thumbsDown: 0,
    markedWrong: 0,
    totalTokens: 0,
    satisfactionPct: null as number | null,
    cartConversionPct: 0,
    fastRouterPct: 0,
  });
  const [trendingQueries, setTrendingQueries] = useState<Array<{ text: string; count: number }>>([]);
  const [topRecommendedProducts, setTopRecommendedProducts] = useState<Array<{ name: string; count: number }>>([]);
  const [topEntryPages, setTopEntryPages] = useState<Array<{ page: string; count: number }>>([]);
  const [recentDislikeFeedback, setRecentDislikeFeedback] = useState<
    Array<{ id: string; content: string; feedback?: string | null; note?: string | null; created_at: string }>
  >([]);
  const [chatsLoading, setChatsLoading] = useState(false);

  // Dedicated Assistant API Key state (stored encrypted server-side; never returned in plaintext)
  const [keyStatus, setKeyStatus] = useState<{
    hasDedicatedKey: boolean;
    dedicatedMask: string;
    hasSharedKey: boolean;
    sharedMask: string;
  }>({ hasDedicatedKey: false, dedicatedMask: '', hasSharedKey: false, sharedMask: '' });
  const [dedicatedKeyInput, setDedicatedKeyInput] = useState('');
  const [savingKey, setSavingKey] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  const resolved = resolveAssistantConfig(settings, draft);

  const patchDraft = (patch: Partial<AssistantConfig>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const payload: AssistantConfig = {
        ...resolved,
      };
      const res = await updateSettingsSafe({ assistant_config: payload });
      if (!res.success) {
        toast.error(res.error || 'Failed to save AI Assistant settings');
        return;
      }
      setDraft(payload);
      toast.success(
        payload.enabled
          ? 'AI Assistant published & active!'
          : 'AI Assistant draft saved (currently OFF).'
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const loadTraining = useCallback(async () => {
    setTrainingLoading(true);
    try {
      const res = await fetch('/api/admin/ai-assistant/training', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok) setTrainingItems(data.items || []);
    } catch {
      toast.error('Failed to load training items');
    } finally {
      setTrainingLoading(false);
    }
  }, []);

  const loadChats = useCallback(async () => {
    setChatsLoading(true);
    try {
      const res = await fetch('/api/admin/ai-assistant/chats', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok) {
        setSessions(data.sessions || []);
        if (data.stats) setStats((prev) => ({ ...prev, ...data.stats }));
        if (Array.isArray(data.trendingQueries)) setTrendingQueries(data.trendingQueries);
        if (Array.isArray(data.topRecommendedProducts)) setTopRecommendedProducts(data.topRecommendedProducts);
        if (Array.isArray(data.topEntryPages)) setTopEntryPages(data.topEntryPages);
        if (Array.isArray(data.recentDislikeFeedback)) setRecentDislikeFeedback(data.recentDislikeFeedback);
      }
    } catch {
      toast.error('Failed to load chats & reports');
    } finally {
      setChatsLoading(false);
    }
  }, []);

  const loadBrain = useCallback(async (refresh = false) => {
    setBrainLoading(true);
    try {
      const res = await fetch(
        `/api/admin/ai-assistant/brain${refresh ? '?refresh=1' : ''}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (res.ok && data.profile) {
        setBrainProfile(data.profile);
        if (refresh) toast.success('Live Store Brain synced from database!');
      }
    } catch {
      if (refresh) toast.error('Failed to sync Store Brain');
    } finally {
      setBrainLoading(false);
    }
  }, []);

  const handleExportTrainingPack = () => {
    const pack = {
      version: 1,
      exported_at: new Date().toISOString(),
      store_name: settings?.store_name || 'Store',
      assistant_profile: {
        name: resolved.name,
        launcher_label: resolved.launcher_label,
        greeting: resolved.greeting,
        tone: resolved.tone,
        quick_buttons: resolved.quick_buttons,
        business_hours: resolved.business_hours,
        whatsapp_handoff_message: resolved.whatsapp_handoff_message,
        proactive_nudge_enabled: resolved.proactive_nudge_enabled,
        proactive_nudge_text: resolved.proactive_nudge_text,
        custom_instructions: resolved.custom_instructions,
        google_sheet_url: draft.google_sheet_url ?? settings?.assistant_config?.google_sheet_url ?? '',
      },
      auto_extracted_brain: brainProfile
        ? {
            active_products: brainProfile.activeProductCount,
            sale_count: brainProfile.saleCount,
            dominant_season: brainProfile.dominantSeason ?? null,
            available_seasons: brainProfile.availableSeasons,
            categories: brainProfile.categories,
            sizes: brainProfile.allSizes,
            colors: brainProfile.topColors,
            materials_or_specs: brainProfile.materialsOrSpecs || [],
            title_tokens: brainProfile.brandsOrTitleTokens || [],
            price_bounds: { min: brainProfile.minPrice, max: brainProfile.maxPrice },
          }
        : null,
      training_items: trainingItems.map((it) => ({
        kind: it.kind,
        title: it.title || '',
        input_text: it.input_text,
        output_text: it.output_text,
        active: it.active !== false,
      })),
    };
    const blob = new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = (settings?.store_name || 'store').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    a.href = url;
    a.download = `${slug}-ai-training-pack.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Training Pack exported (.json) — safe to edit with AI & import into any store!');
  };

  const handleCopyClaudePrompt = async () => {
    const pack = {
      version: 1,
      store_name: settings?.store_name || 'Store',
      assistant_profile: {
        name: resolved.name,
        launcher_label: resolved.launcher_label,
        greeting: resolved.greeting,
        quick_buttons: resolved.quick_buttons,
        tone: resolved.tone,
        business_hours: resolved.business_hours,
        whatsapp_handoff_message: resolved.whatsapp_handoff_message,
        custom_instructions: resolved.custom_instructions,
      },
      auto_extracted_brain: brainProfile
        ? {
            active_products: brainProfile.activeProductCount,
            sale_count: brainProfile.saleCount,
            dominant_season: brainProfile.dominantSeason ?? null,
            available_seasons: brainProfile.availableSeasons,
            categories: brainProfile.categories,
            sizes: brainProfile.allSizes,
            colors: brainProfile.topColors,
            materials_or_specs: brainProfile.materialsOrSpecs || [],
            price_bounds: { min: brainProfile.minPrice, max: brainProfile.maxPrice },
          }
        : null,
      training_items: trainingItems.map((it) => ({
        kind: it.kind,
        title: it.title || '',
        input_text: it.input_text,
        output_text: it.output_text,
      })),
    };
    const promptText = [
      `<role>You are Claude (Anthropic), a senior e-commerce AI Salesman Trainer & Store Brain Architect.</role>`,
      `<task>`,
      `Edit and upgrade the single-file Store Brain JSON below for my store.`,
      `Keep the EXACT same JSON schema & keys (assistant_profile + training_items with kind: "synonym" | "instruction" | "qa" | "test_case").`,
      `</task>`,
      `<rules>`,
      `1. Zero hardcoded fake stock, fake discounts, or invented restock dates.`,
      `2. Keep salesman replies crisp (1-2 short sentences, plain text only, zero ** markdown).`,
      `3. Tailor greeting, quick_buttons, custom_instructions, Roman Urdu + English synonyms, policies, FAQs, and test_cases specifically for my store niche.`,
      `4. OUTPUT STRICTLY VALID JSON ONLY (ready to save as .json and upload directly via Import JSON — no extra prose outside the JSON).`,
      `</rules>`,
      `<current_store_brain_json>`,
      JSON.stringify(pack, null, 2),
      `</current_store_brain_json>`,
    ].join('\n');
    setCopyingClaudePrompt(true);
    try {
      await navigator.clipboard.writeText(promptText);
      toast.success('Claude AI (Anthropic) Brain Prompt copied! Paste in Claude, customize for any store & Import JSON.');
    } catch {
      toast.error('Clipboard blocked — use Export JSON instead.');
    } finally {
      setCopyingClaudePrompt(false);
    }
  };

  const handleClearAllTraining = async () => {
    if (!confirmClearArmed) {
      setConfirmClearArmed(true);
      toast.warning('Tap "Confirm Clear All" once more to wipe all saved training items & instructions.');
      setTimeout(() => setConfirmClearArmed(false), 6000);
      return;
    }
    setConfirmClearArmed(false);
    setClearingTraining(true);
    try {
      const res = await fetch('/api/admin/ai-assistant/training?all=1', { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed to clear training data');
      const clearedCfg: AssistantConfig = { ...resolved, custom_instructions: '' };
      await updateSettingsSafe({ assistant_config: clearedCfg });
      setDraft(clearedCfg);
      setTrainingItems([]);
      toast.success('All old training data cleared cleanly — ready for fresh Import JSON!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Clear failed');
    } finally {
      setClearingTraining(false);
    }
  };

  const handleDownloadCsvTemplate = () => {
    const header = 'kind,title,input_text,output_text';
    const sampleRows = (trainingItems.length > 0
      ? trainingItems
      : [
          { kind: 'synonym', title: 'Hoodie spelling', input_text: 'hudi, huddi, hoody', output_text: 'hoodie' },
          { kind: 'instruction', title: 'Size guidance', input_text: 'Sizing tip', output_text: 'Always pre-select requested size and share Size Chart when asked.' },
          { kind: 'qa', title: 'Delivery time', input_text: 'Delivery kitne din mein hoti hai?', output_text: 'Pakistan bhar mein 2-4 working days mein Cash on Delivery mil jati hai.' },
          { kind: 'test_case', title: 'Kids age query', input_text: 'mera beta 6 saal ka hai hoodie dikhao', output_text: 'Should show real in-stock boys hoodies with 5-6y pre-selected' },
        ]
    ).map((r) =>
      [r.kind, r.title || '', r.input_text || '', r.output_text || '']
        .map((c) => `"${String(c).replace(/"/g, '""')}"`)
        .join(',')
    );
    const csv = [header, ...sampleRows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(settings?.store_name || 'store').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-ai-training-sheet.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Google Sheet CSV template downloaded — upload to Google Sheets & paste its link below!');
  };

  const handleSyncGoogleSheet = async () => {
    const url = (draft.google_sheet_url ?? settings?.assistant_config?.google_sheet_url ?? '').trim();
    if (!url) {
      toast.error('Please paste your Google Sheet URL first');
      return;
    }
    setSyncingSheet(true);
    try {
      const res = await fetch('/api/admin/ai-assistant/sync-sheet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sheetUrl: url, replaceExisting: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Google Sheet sync failed');
      // Persist the sheet URL in settings so future 1-click syncs remember it
      await updateSettingsSafe({ assistant_config: { ...resolved, google_sheet_url: url } });
      await loadTraining();
      toast.success(`Synced ${data.imported} training items from Google Sheet!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Google Sheet sync failed');
    } finally {
      setSyncingSheet(false);
    }
  };

  const handleRunSmartTestSuite = async () => {
    setRunningTests(true);
    setTestSuiteResults([]);
    const customTests = trainingItems
      .filter((t) => t.kind === 'test_case' && t.input_text.trim())
      .slice(0, 3)
      .map((t) => ({
        label: t.title || 'Custom Test',
        prompt: t.input_text.trim(),
        check: (d: { reply?: string }) => Boolean(d.reply && d.reply.length > 5),
        hint: t.output_text || 'Check reply quality',
      }));

    const builtinTests = [
      {
        label: 'Instant Greeting',
        prompt: 'hi',
        check: (d: { products?: unknown[]; reply?: string }) =>
          (d.products?.length ?? 0) === 0 && Boolean(d.reply),
        hint: 'Greeting should be instant with 0 dumped products',
      },
      {
        label: 'Off-Topic Security Guard',
        prompt: 'weather kaisa hai',
        check: (d: { products?: unknown[]; reply?: string }) =>
          (d.products?.length ?? 0) === 0 && /sirf|shopping|store|madad/i.test(d.reply || ''),
        hint: 'Off-topic queries must be blocked instantly',
      },
      {
        label: 'Guided Funnel (No Salam Glitch)',
        prompt: 'Girls (Beti)',
        check: (d: { reply?: string; quickReplies?: string[] }) =>
          !/walaikum/i.test(d.reply || '') && (d.quickReplies?.length ?? 0) > 0,
        hint: 'Should NOT say Walaikum Assalam and should offer DB-verified sizes',
      },
      {
        label: 'Best Sellers (Real Cards)',
        prompt: 'Best Sellers',
        check: (d: { products?: unknown[]; quickReplies?: string[] }) =>
          (d.products?.length ?? 0) > 0 &&
          !(d.quickReplies || []).some((q) => q.toLowerCase() === 'best sellers'),
        hint: 'Must show real in-stock cards and never repeat the clicked chip',
      },
      {
        label: 'Seasonal Truth Guard',
        prompt: 'summer',
        check: (d: { products?: Array<{ name?: string }> }) =>
          !(d.products || []).some((p) => /winter|fleece|hoodie/i.test(p.name || '')),
        hint: 'Never return Winter/Fleece items when shopper asks for Summer',
      },
      {
        label: 'Price Range Filter (500 se 1500)',
        prompt: '500 se 1500',
        check: (d: { products?: Array<{ price?: number }> }) =>
          (d.products?.length ?? 0) > 0 &&
          (d.products || []).every((p) => (p.price ?? 0) >= 500 && (p.price ?? 0) <= 1500),
        hint: 'All returned cards must strictly fall within Rs. 500 - Rs. 1,500',
      },
      {
        label: 'Policy Guard (No Cards)',
        prompt: 'Return policy kya hai?',
        check: (d: { products?: unknown[]; reply?: string }) =>
          (d.products?.length ?? 0) === 0 && Boolean(d.reply && d.reply.length > 10),
        hint: 'Policy/Return questions must NEVER return product cards',
      },
      {
        label: 'Size Chart Relevance Guard',
        prompt: 'Jeans ka size chart',
        check: (d: { products?: unknown[]; sizeChart?: { name?: string } | null }) =>
          (d.products?.length ?? 0) === 0 &&
          (!d.sizeChart || !/tracksuit/i.test(d.sizeChart.name || '')),
        hint: 'Never show an unrelated Tracksuit chart when shopper asks for Jeans size chart',
      },
      {
        label: 'Around Budget (2000 ke round about)',
        prompt: '2000 ke round about',
        check: (d: { products?: Array<{ price?: number }> }) =>
          (d.products?.length ?? 0) > 0 &&
          (d.products || []).every((p) => (p.price ?? 0) >= 1600 && (p.price ?? 0) <= 2400),
        hint: 'Around 2000 should strictly match ±20% band (Rs. 1,600 - Rs. 2,400)',
      },
    ];

    const suite = [...builtinTests, ...customTests];
    const results: typeof testSuiteResults = [];

    for (const test of suite) {
      const t0 = Date.now();
      try {
        const res = await fetch('/api/assistant/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: test.prompt,
            visitorId: `admin-smart-test-${Date.now()}`,
            pagePath: '/',
          }),
        });
        const data = await res.json();
        const ms = Date.now() - t0;
        const passed = res.ok && test.check(data);
        let suggestion: string | undefined;
        if (!passed) {
          suggestion = test.hint;
        } else if (ms > 4500 && data.provider !== 'fast-router') {
          suggestion = `Took ${(ms / 1000).toFixed(1)}s — consider switching Model to gemini-2.5-flash-lite or Groq Llama 3.3 for <1.5s speed.`;
        }
        results.push({
          label: test.label,
          prompt: test.prompt,
          passed,
          ms,
          productsCount: data.products?.length ?? 0,
          reply: data.reply || data.error || 'No reply',
          suggestion,
        });
      } catch (err) {
        results.push({
          label: test.label,
          prompt: test.prompt,
          passed: false,
          ms: Date.now() - t0,
          productsCount: 0,
          reply: err instanceof Error ? err.message : 'Request failed',
          suggestion: 'Check API key in Model tab or network connection.',
        });
      }
      setTestSuiteResults([...results]);
    }
    setRunningTests(false);
    const passCount = results.filter((r) => r.passed).length;
    toast.success(`Smart Test Suite finished: ${passCount}/${results.length} passed!`);
  };

  const processImportJsonFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const rawItems = Array.isArray(parsed?.training_items)
        ? parsed.training_items
        : Array.isArray(parsed?.items)
        ? parsed.items
        : [];
      const incomingItems: DiffItem[] = (rawItems as Array<Record<string, unknown>>)
        .filter((r) => r && typeof r === 'object')
        .map((r) => ({
          kind: (['instruction', 'qa', 'synonym', 'test_case'].includes(String(r.kind))
            ? String(r.kind)
            : 'qa') as DiffItem['kind'],
          title: String(r.title || r.input_text || '').slice(0, 120),
          input_text: String(r.input_text || '').trim(),
          output_text: String(r.output_text || '').trim(),
          active: r.active !== false,
        }))
        .filter((r) => r.input_text || r.output_text);

      const existingItems: DiffItem[] = trainingItems.map((t) => ({
        kind: t.kind,
        title: t.title,
        input_text: t.input_text,
        output_text: t.output_text,
        active: t.active,
      }));

      const diff = computeBrainImportDiff(existingItems, incomingItems, importMode);
      setPendingImport({ fileName: file.name, parsed, diff });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Invalid training JSON file');
    }
  };

  const confirmImportJsonFile = async () => {
    if (!pendingImport) return;
    setImportingPack(true);
    try {
      const parsed = pendingImport.parsed;
      const prof = (parsed?.assistant_profile as Record<string, unknown>) || parsed;

      // Apply editable profile fields (never touches API keys/secrets; NEVER silently appends old instructions to new ones!)
      const nextPatch: Partial<AssistantConfig> = {};
      if (typeof prof.greeting === 'string') nextPatch.greeting = prof.greeting;
      if (typeof prof.custom_instructions === 'string') nextPatch.custom_instructions = prof.custom_instructions;
      if (Array.isArray(prof.quick_buttons)) {
        nextPatch.quick_buttons = prof.quick_buttons.map(String).filter(Boolean);
      }
      if (typeof prof.business_hours === 'string') nextPatch.business_hours = prof.business_hours;
      if (typeof prof.whatsapp_handoff_message === 'string') {
        nextPatch.whatsapp_handoff_message = prof.whatsapp_handoff_message;
      }
      if (typeof prof.tone === 'string') nextPatch.tone = prof.tone as AssistantConfig['tone'];

      if (Object.keys(nextPatch).length > 0 && importMode !== 'append') {
        const merged: AssistantConfig = { ...resolved, ...nextPatch };
        const saveRes = await updateSettingsSafe({ assistant_config: merged });
        if (!saveRes.success) throw new Error(saveRes.error || 'Failed to save imported profile');
        setDraft(merged);
      }

      let importedCount = 0;
      let updatedCount = 0;
      const itemsToImport = Array.isArray(parsed?.training_items)
        ? parsed.training_items
        : Array.isArray(parsed?.items)
        ? parsed.items
        : [];
      if (itemsToImport.length > 0) {
        const res = await fetch('/api/admin/ai-assistant/training', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            importMode,
            items: itemsToImport,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to import training items');
        importedCount = data.imported || 0;
        updatedCount = data.updated || 0;
        await loadTraining();
      }
      setPendingImport(null);
      toast.success(
        importMode === 'merge'
          ? `Merged & Upgraded! (${updatedCount} upgraded, ${importedCount} new added)`
          : importMode === 'replace'
          ? `Old cleaned & new Brain imported! (${importedCount} items loaded)`
          : `Appended ${importedCount} new training items!`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setImportingPack(false);
    }
  };

  const handleImportTrainingPack = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processImportJsonFile(file);
  };

  const handleSaveTrainingEdit = async (id: string) => {
    if (!editTrainingInput.trim() && !editTrainingOutput.trim()) {
      toast.error('Please enter input or output text');
      return;
    }
    setSavingTrainingEdit(true);
    try {
      const res = await fetch('/api/admin/ai-assistant/training', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          input_text: editTrainingInput.trim(),
          output_text: editTrainingOutput.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update');
      setTrainingItems((prev) => prev.map((it) => (it.id === id ? data.item : it)));
      setEditingTrainingId(null);
      toast.success('Training item updated!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setSavingTrainingEdit(false);
    }
  };

  const loadBrainVersions = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/ai-assistant/brain-versions', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setBrainVersions(Array.isArray(data.versions) ? data.versions : []);
      }
    } catch {
      // ignore if migration pending
    }
  }, []);

  const handleSaveBrainSnapshot = async () => {
    setSavingSnapshot(true);
    try {
      const res = await fetch('/api/admin/ai-assistant/brain-versions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'snapshot' }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Snapshot failed');
        return;
      }
      toast.success(`Saved Brain snapshot v${data.version?.version_number || ''}`);
      await loadBrainVersions();
    } catch {
      toast.error('Failed to save Brain snapshot');
    } finally {
      setSavingSnapshot(false);
    }
  };

  const handleRestoreBrainVersion = async (versionId: string, versionNumber: number) => {
    setRestoringVersionId(versionId);
    try {
      const res = await fetch('/api/admin/ai-assistant/brain-versions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'restore', versionId }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Restore failed');
        return;
      }
      toast.success(`Restored Brain v${versionNumber} (${data.restoredCount} items)`);
      await loadTraining();
    } catch {
      toast.error('Failed to restore Brain version');
    } finally {
      setRestoringVersionId(null);
    }
  };

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      if (activeTab === 'training') {
        void loadTraining();
        void loadBrainVersions();
        if (!brainProfile) void loadBrain(false);
      }
      if (activeTab === 'chats' || activeTab === 'reports') void loadChats();
    });
    return () => {
      active = false;
    };
  }, [activeTab, loadTraining, loadBrainVersions, loadBrain, brainProfile, loadChats]);

  const loadKeyStatus = useCallback(async (provider: string) => {
    if (!provider) return;
    try {
      const res = await fetch(
        `/api/admin/ai-assistant/key?provider=${encodeURIComponent(provider)}`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const data = await res.json();
        setKeyStatus({
          hasDedicatedKey: Boolean(data.hasDedicatedKey),
          dedicatedMask: data.dedicatedMask || '',
          hasSharedKey: Boolean(data.hasSharedKey),
          sharedMask: data.sharedMask || '',
        });
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (activeTab !== 'model') return;
    let active = true;
    queueMicrotask(() => {
      if (active) void loadKeyStatus(resolved.primary_provider);
    });
    return () => {
      active = false;
    };
  }, [activeTab, resolved.primary_provider, loadKeyStatus]);

  const handleSaveDedicatedKey = async (clear = false) => {
    if (!clear && !dedicatedKeyInput.trim()) {
      toast.error('Please paste an API key first');
      return;
    }
    setSavingKey(true);
    try {
      const res = await fetch('/api/admin/ai-assistant/key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: resolved.primary_provider,
          apiKey: clear ? '' : dedicatedKeyInput.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save key');
      setDedicatedKeyInput('');
      setKeyStatus((prev) => ({
        ...prev,
        hasDedicatedKey: Boolean(data.hasDedicatedKey),
        dedicatedMask: data.dedicatedMask || '',
      }));
      toast.success(clear ? 'Dedicated key cleared (using shared AI Settings key)' : 'Dedicated encrypted API key saved!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save key');
    } finally {
      setSavingKey(false);
    }
  };

  const handleTestKey = async () => {
    const keyToTest = dedicatedKeyInput.trim();
    if (!keyToTest) {
      toast.error('Paste the API key in the box to test it (same as AI Settings)');
      return;
    }
    setTestingKey(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/ai/test-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: resolved.primary_provider,
          apiKey: keyToTest,
          model: resolved.primary_model,
        }),
      });
      const data = await res.json();
      if (res.ok && (data.valid || data.success)) {
        setTestResult({ ok: true, text: `Connected (${resolved.primary_provider} · ${resolved.primary_model})` });
        toast.success('API Key verified successfully!');
      } else {
        const msg = data.error || 'Key verification failed';
        setTestResult({ ok: false, text: msg });
        toast.error(msg);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Test request failed';
      setTestResult({ ok: false, text: msg });
      toast.error(msg);
    } finally {
      setTestingKey(false);
    }
  };

  const openSession = async (id: string) => {
    setSelectedSessionId(id);
    try {
      const res = await fetch(`/api/admin/ai-assistant/chats?sessionId=${encodeURIComponent(id)}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (res.ok) setSessionMessages(data.messages || []);
    } catch {
      toast.error('Failed to load chat transcript');
    }
  };

  const handleAddTraining = async () => {
    if (!newInput.trim() && !newOutput.trim()) {
      toast.error('Please enter details before adding');
      return;
    }
    setAddingTraining(true);
    try {
      const res = await fetch('/api/admin/ai-assistant/training', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: newKind,
          title: newKind.toUpperCase(),
          input_text: newInput.trim(),
          output_text: newOutput.trim(),
          active: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Add failed');
      setTrainingItems((prev) => [data.item, ...prev]);
      setNewInput('');
      setNewOutput('');
      toast.success('Training rule added!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to add');
    } finally {
      setAddingTraining(false);
    }
  };

  const handleSeedSynonyms = async () => {
    setAddingTraining(true);
    try {
      for (const syn of DEFAULT_SYNONYMS) {
        await fetch('/api/admin/ai-assistant/training', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: 'synonym',
            title: 'SYNONYM',
            input_text: syn.input_text,
            output_text: syn.output_text,
            active: true,
          }),
        });
      }
      await loadTraining();
      toast.success('Roman Urdu synonyms added!');
    } catch {
      toast.error('Failed to seed synonyms');
    } finally {
      setAddingTraining(false);
    }
  };

  const handleDeleteTraining = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/ai-assistant/training?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Delete failed');
      setTrainingItems((prev) => prev.filter((item) => item.id !== id));
      toast.success('Deleted');
    } catch {
      toast.error('Failed to delete');
    }
  };

  const handleMarkWrong = async (msg: ChatMessageRow) => {
    try {
      const next = !msg.marked_wrong;
      const res = await fetch('/api/admin/ai-assistant/chats', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messageId: msg.id, marked_wrong: next }),
      });
      if (!res.ok) throw new Error('Update failed');
      setSessionMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, marked_wrong: next } : m))
      );
      toast.success(next ? 'Marked as wrong answer' : 'Unmarked');
    } catch {
      toast.error('Failed to update');
    }
  };

  if (loading && !settings) {
    return (
      <div className="space-y-4">
        <div className="h-20 rounded-2xl bg-white border border-gray-200 animate-pulse" />
        <div className="h-96 rounded-2xl bg-white border border-gray-200 animate-pulse" />
      </div>
    );
  }

  const allProviderNames = PROVIDERS.flatMap((g) => g.options);
  const primaryModels = TEXT_MODELS[resolved.primary_provider] || [];
  const fallbackModels = TEXT_MODELS[resolved.fallback_provider] || [];
  const showPreview = ['look', 'behaviour', 'data', 'model'].includes(activeTab);

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white border border-gray-200 rounded-2xl p-4 sm:p-5 shadow-2xs">
        <div className="flex items-start gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0 shadow-xs"
            style={{ backgroundColor: resolved.accent_color }}
          >
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-black text-gray-900 tracking-tight">AI Assistant</h1>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-gray-100 text-gray-600">
                {settings?.store_name || 'Current Store'}
              </span>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">
              Appearance-linked AI Shop Salesman · Live DB stock, sizes, cart &amp; self-training
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {/* Master ON/OFF Toggle */}
          <label className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl border border-gray-200 bg-gray-50 cursor-pointer select-none">
            <span className="text-xs font-extrabold text-gray-700">
              {resolved.enabled ? 'ON' : 'OFF'}
            </span>
            <input
              type="checkbox"
              checked={resolved.enabled}
              onChange={(e) => patchDraft({ enabled: e.target.checked })}
              className="sr-only peer"
            />
            <div className="relative w-10 h-5 bg-gray-300 rounded-full peer peer-checked:bg-emerald-500 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-5" />
          </label>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1a1a2e] hover:bg-[#e94560] disabled:opacity-70 text-white text-xs font-bold transition-all shadow-sm cursor-pointer"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{saving ? 'Saving...' : 'Save & Publish'}</span>
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex border-b border-gray-200 gap-1 overflow-x-auto">
        {(
          [
            { id: 'look', label: 'Look' },
            { id: 'behaviour', label: 'Behaviour' },
            { id: 'data', label: 'Data' },
            { id: 'model', label: 'Model' },
            { id: 'training', label: 'Training' },
            { id: 'improve', label: 'Improve & Searches' },
            { id: 'chats', label: 'Chats' },
            { id: 'reports', label: 'Reports' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-all whitespace-nowrap cursor-pointer ${
              activeTab === tab.id
                ? 'border-[#e94560] text-[#e94560]'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Main Content Grid */}
      <div className={`grid grid-cols-1 ${showPreview ? 'lg:grid-cols-12' : ''} gap-6 items-start`}>
        <div className={showPreview ? 'lg:col-span-7 space-y-4' : 'space-y-4'}>
          {/* TAB 1: LOOK */}
          {activeTab === 'look' && (
            <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-4 shadow-2xs">
              <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                <div>
                  <h2 className="text-sm font-extrabold text-gray-900">
                    Attach to Store Appearance Automatically
                  </h2>
                  <p className="text-xs text-gray-500">
                    Inherits your store&apos;s primary color, font &amp; logo automatically across every store.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={resolved.use_store_appearance}
                  onChange={(e) => patchDraft({ use_store_appearance: e.target.checked })}
                  className="h-4 w-4 accent-[#e94560] rounded cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-700">Assistant Name</label>
                  <input
                    type="text"
                    value={draft.name ?? ''}
                    onChange={(e) => patchDraft({ name: e.target.value })}
                    placeholder={resolved.name}
                    className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs font-semibold"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-700">Launcher Label</label>
                  <input
                    type="text"
                    value={draft.launcher_label ?? ''}
                    onChange={(e) => patchDraft({ launcher_label: e.target.value })}
                    placeholder="Ask AI Salesman"
                    className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs font-semibold"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-700">
                  Avatar / Logo URL <span className="font-normal text-gray-400">(blank = Store Logo)</span>
                </label>
                <input
                  type="url"
                  value={draft.avatar_url ?? ''}
                  onChange={(e) => patchDraft({ avatar_url: e.target.value })}
                  placeholder={settings?.logo_url || 'https://...'}
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs font-medium"
                />
              </div>

              {!resolved.use_store_appearance && (
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-700">Custom Accent Color</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={resolved.accent_color}
                      onChange={(e) => patchDraft({ accent_color: e.target.value })}
                      className="w-10 h-10 rounded-lg border border-gray-200 cursor-pointer"
                    />
                    <input
                      type="text"
                      value={draft.accent_color ?? resolved.accent_color}
                      onChange={(e) => patchDraft({ accent_color: e.target.value })}
                      className="h-10 px-3 rounded-xl border border-gray-200 text-xs font-mono"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-700">Corner Style</label>
                  <select
                    value={resolved.corner_style}
                    onChange={(e) =>
                      patchDraft({ corner_style: e.target.value as AssistantConfig['corner_style'] })
                    }
                    className="w-full h-10 px-2.5 rounded-xl border border-gray-200 text-xs font-semibold"
                  >
                    <option value="rounded">Rounded</option>
                    <option value="pill">Soft Pill</option>
                    <option value="sharp">Clean Sharp</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-700">Launcher Side</label>
                  <select
                    value={resolved.launcher_position}
                    onChange={(e) =>
                      patchDraft({ launcher_position: e.target.value as 'right' | 'left' })
                    }
                    className="w-full h-10 px-2.5 rounded-xl border border-gray-200 text-xs font-semibold"
                  >
                    <option value="right">Bottom Right</option>
                    <option value="left">Bottom Left</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-700">Animation</label>
                  <select
                    value={resolved.animation_style}
                    onChange={(e) =>
                      patchDraft({
                        animation_style: e.target.value as AssistantConfig['animation_style'],
                      })
                    }
                    className="w-full h-10 px-2.5 rounded-xl border border-gray-200 text-xs font-semibold"
                  >
                    <option value="smooth">Smooth</option>
                    <option value="snappy">Snappy</option>
                    <option value="none">None (Minimal)</option>
                  </select>
                </div>
              </div>

              {/* Fine-Grained Device Screen Placement Controls (Up / Down / Left / Right) */}
              <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200 space-y-2.5">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-gray-600">
                  Launcher Position Offsets (Mobile &amp; Desktop — Auto-Lifts Above Cart Bar)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-gray-700 flex justify-between">
                      <span>Mobile Bottom</span>
                      <span className="font-mono text-gray-500">{resolved.launcher_offset_mobile_px}px</span>
                    </label>
                    <input
                      type="range"
                      min={64}
                      max={260}
                      step={4}
                      value={resolved.launcher_offset_mobile_px}
                      onChange={(e) =>
                        patchDraft({ launcher_offset_mobile_px: Number(e.target.value) })
                      }
                      className="w-full accent-[#e94560] cursor-pointer"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-gray-700 flex justify-between">
                      <span>Desktop Bottom</span>
                      <span className="font-mono text-gray-500">{resolved.launcher_offset_desktop_px}px</span>
                    </label>
                    <input
                      type="range"
                      min={16}
                      max={220}
                      step={4}
                      value={resolved.launcher_offset_desktop_px}
                      onChange={(e) =>
                        patchDraft({ launcher_offset_desktop_px: Number(e.target.value) })
                      }
                      className="w-full accent-[#e94560] cursor-pointer"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-gray-700 flex justify-between">
                      <span>Side Margin (L/R)</span>
                      <span className="font-mono text-gray-500">{resolved.launcher_horizontal_px}px</span>
                    </label>
                    <input
                      type="range"
                      min={8}
                      max={80}
                      step={2}
                      value={resolved.launcher_horizontal_px}
                      onChange={(e) =>
                        patchDraft({ launcher_horizontal_px: Number(e.target.value) })
                      }
                      className="w-full accent-[#e94560] cursor-pointer"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2">
                <label className="flex items-center justify-between p-3 rounded-xl border border-gray-200 bg-gray-50/50 cursor-pointer">
                  <span className="text-xs font-bold text-gray-700">Typing Effect</span>
                  <input
                    type="checkbox"
                    checked={resolved.typing_effect}
                    onChange={(e) => patchDraft({ typing_effect: e.target.checked })}
                    className="h-4 w-4 accent-[#e94560]"
                  />
                </label>
                <label className="flex items-center justify-between p-3 rounded-xl border border-gray-200 bg-gray-50/50 cursor-pointer">
                  <span className="text-xs font-bold text-gray-700">Subtle Sound</span>
                  <input
                    type="checkbox"
                    checked={resolved.sound_enabled}
                    onChange={(e) => patchDraft({ sound_enabled: e.target.checked })}
                    className="h-4 w-4 accent-[#e94560]"
                  />
                </label>
              </div>
            </div>
          )}

          {/* TAB 2: BEHAVIOUR */}
          {activeTab === 'behaviour' && (
            <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-4 shadow-2xs">
              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-700">Welcome Greeting</label>
                <textarea
                  rows={2}
                  value={draft.greeting ?? resolved.greeting}
                  onChange={(e) => patchDraft({ greeting: e.target.value })}
                  className="w-full p-3 rounded-xl border border-gray-200 text-xs font-medium resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-700">Salesman Language &amp; Auto-Understanding</label>
                  <select
                    value={resolved.tone}
                    onChange={(e) =>
                      patchDraft({ tone: e.target.value as AssistantConfig['tone'] })
                    }
                    className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs font-semibold"
                  >
                    <option value="auto">Auto-Detect All Languages (Roman Urdu, اردو, English, etc.)</option>
                    <option value="friendly_roman_urdu">Friendly Roman Urdu</option>
                    <option value="urdu_script">Urdu Script (اردو)</option>
                    <option value="bilingual">Bilingual (Roman Urdu + English)</option>
                    <option value="polite_english">Polite English</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-700">Business Hours</label>
                  <input
                    type="text"
                    value={draft.business_hours ?? resolved.business_hours}
                    onChange={(e) => patchDraft({ business_hours: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs font-medium"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-700">
                  Auto-Clear Idle Chat Session (Fresh Start for Returning Shoppers)
                </label>
                <select
                  value={draft.session_ttl_minutes ?? resolved.session_ttl_minutes}
                  onChange={(e) => patchDraft({ session_ttl_minutes: Number(e.target.value) })}
                  className="w-full sm:w-72 h-10 px-3 rounded-xl border border-gray-200 bg-white text-xs font-bold text-gray-800 cursor-pointer"
                >
                  <option value={15}>15 Minutes</option>
                  <option value={20}>20 Minutes</option>
                  <option value={30}>30 Minutes (Recommended)</option>
                  <option value={60}>60 Minutes (1 Hour)</option>
                  <option value={0}>Never (Keep Until New Chat)</option>
                </select>
                <p className="text-[11px] text-gray-400">
                  Automatically clears old chat history &amp; stale filters after inactivity so shoppers never see old products again.
                </p>
              </div>

              <label className="flex items-center justify-between p-3 rounded-xl border border-gray-200 bg-gray-50/50 cursor-pointer">
                <div>
                  <span className="text-xs font-bold text-gray-800 block">
                    In-Chat Language Switcher (Auto / Roman Urdu / اردو / English)
                  </span>
                  <span className="text-[11px] text-gray-400">
                    Understands broken spellings &amp; all languages automatically, plus lets customers switch anytime.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={resolved.allow_customer_language_switch}
                  onChange={(e) => patchDraft({ allow_customer_language_switch: e.target.checked })}
                  className="h-4 w-4 accent-[#e94560]"
                />
              </label>

              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-700">
                  Quick Starter Buttons <span className="font-normal text-gray-400">(comma separated)</span>
                </label>
                <input
                  type="text"
                  value={resolved.quick_buttons.join(', ')}
                  onChange={(e) =>
                    patchDraft({
                      quick_buttons: e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs font-semibold"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-700">
                  WhatsApp Handoff Message (uses store WhatsApp: {settings?.whatsapp_number || 'not set'})
                </label>
                <input
                  type="text"
                  value={draft.whatsapp_handoff_message ?? resolved.whatsapp_handoff_message}
                  onChange={(e) => patchDraft({ whatsapp_handoff_message: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs font-medium"
                />
              </div>

              <div className="pt-2 border-t border-gray-100 space-y-2">
                <label className="flex items-center justify-between cursor-pointer">
                  <div>
                    <span className="text-xs font-bold text-gray-800 block">
                      Proactive Nudge (once per visit, dismissible)
                    </span>
                    <span className="text-[11px] text-gray-400">
                      Gently offers help if shopper hesitates on a product page.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={resolved.proactive_nudge_enabled}
                    onChange={(e) => patchDraft({ proactive_nudge_enabled: e.target.checked })}
                    className="h-4 w-4 accent-[#e94560]"
                  />
                </label>
                {resolved.proactive_nudge_enabled && (
                  <input
                    type="text"
                    value={draft.proactive_nudge_text ?? resolved.proactive_nudge_text}
                    onChange={(e) => patchDraft({ proactive_nudge_text: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl border border-gray-200 text-xs font-medium"
                  />
                )}
              </div>
            </div>
          )}

          {/* TAB 3: DATA SOURCES */}
          {activeTab === 'data' && (
            <div className="space-y-4">
            <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-3 shadow-2xs">
              <div>
                <h2 className="text-sm font-extrabold text-gray-900">Live Database Sources</h2>
                <p className="text-xs text-gray-500">
                  Zero file uploads needed — assistant reads directly from your live Supabase tables.
                </p>
              </div>
              {(
                [
                  {
                    key: 'products',
                    label: 'Products & Categories',
                    desc: 'Live catalog titles, descriptions, photos & sale prices.',
                  },
                  {
                    key: 'variants_stock',
                    label: 'Variations & Live Stock',
                    desc: 'Real-time sizes, colors & stock levels (never invents stock).',
                  },
                  {
                    key: 'size_charts',
                    label: 'Size Charts / Guides',
                    desc: 'Shows exact measurements inside chat when customers ask for size.',
                  },
                  {
                    key: 'policies',
                    label: 'Store Policies & FAQs',
                    desc: 'Delivery time, exchange/return policy & COD info.',
                  },
                  {
                    key: 'order_tracking',
                    label: 'Order Status Tracking',
                    desc: 'Verifies order number + matching phone number before showing status.',
                  },
                ] as const
              ).map((src) => (
                <label
                  key={src.key}
                  className="flex items-center justify-between p-3.5 rounded-xl border border-gray-200 bg-gray-50/50 cursor-pointer"
                >
                  <div>
                    <span className="text-xs font-bold text-gray-900 block">{src.label}</span>
                    <span className="text-[11px] text-gray-500">{src.desc}</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={resolved.data_sources[src.key]}
                    onChange={(e) =>
                      patchDraft({
                        data_sources: {
                          ...resolved.data_sources,
                          [src.key]: e.target.checked,
                        },
                      })
                    }
                    className="h-4 w-4 accent-[#e94560] shrink-0"
                  />
                </label>
              ))}

              {/* Optional Optimized Web Search Toggle (Default OFF) */}
              <label className="flex items-center justify-between p-3.5 rounded-xl border border-indigo-200/80 bg-indigo-50/40 cursor-pointer">
                <div className="pr-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-gray-900">
                      Optional Web Search (General Questions Only)
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[10px] font-extrabold uppercase">
                      2.5s Cached · Safe
                    </span>
                  </div>
                  <span className="text-[11px] text-gray-600 block mt-0.5">
                    Default OFF for maximum speed. When ON, helps answer general/complex non-store questions (e.g. fabric care, comparisons) with 10-min cache — NEVER used for store prices, stock, orders, or policies, and logs queries for self-training.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={resolved.allow_web_search}
                  onChange={(e) => patchDraft({ allow_web_search: e.target.checked })}
                  className="h-4 w-4 accent-[#e94560] shrink-0"
                />
              </label>
            </div>

            <AssistantSpotlightPicker
              spotlightCategoryIds={resolved.spotlight_category_ids}
              spotlightProductIds={resolved.spotlight_product_ids}
              onChangeCategories={(ids) => patchDraft({ spotlight_category_ids: ids })}
              onChangeProducts={(ids) => patchDraft({ spotlight_product_ids: ids })}
            />
            </div>
          )}

          {/* TAB 4: MODEL (DEDICATED ENCRYPTED KEY OR SHARED AI KEY VAULT) */}
          {activeTab === 'model' && (
            <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-4 shadow-2xs">
              <div className="rounded-xl bg-blue-50/80 border border-blue-200/80 p-3.5 flex items-start justify-between gap-3">
                <div className="text-xs text-blue-900 space-y-0.5">
                  <p className="font-bold">Encrypted API Key Vault (Dedicated ya Shared)</p>
                  <p className="text-[11px] opacity-85">
                    Aap AI Assistant ka <strong>alag dedicated API key</strong> neeche save kar sakte hain, ya blank chhor dein to Settings → AI Settings wali key auto-use hogi.
                  </p>
                </div>
                <Link
                  href="/admin/settings?tab=ai_settings"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-blue-200 text-[11px] font-bold text-blue-700 shrink-0 hover:bg-blue-50"
                >
                  <span>Shared Keys</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              </div>

              {/* Dedicated Encrypted API Key Box for Selected Primary Provider */}
              <div className="p-3.5 rounded-xl border border-gray-200 bg-gray-50/60 space-y-2.5">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <label className="text-xs font-bold text-gray-800">
                    Dedicated API Key for <span className="uppercase text-[#e94560]">{resolved.primary_provider}</span> (Optional)
                  </label>
                  <span className="text-[10.5px] font-bold">
                    {keyStatus.hasDedicatedKey ? (
                      <span className="text-emerald-600">Dedicated Saved ({keyStatus.dedicatedMask})</span>
                    ) : keyStatus.hasSharedKey ? (
                      <span className="text-blue-600">Using Shared Key ({keyStatus.sharedMask})</span>
                    ) : (
                      <span className="text-amber-600">No key saved for {resolved.primary_provider}</span>
                    )}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="password"
                    value={dedicatedKeyInput}
                    onChange={(e) => {
                      setDedicatedKeyInput(e.target.value);
                      setTestResult(null);
                    }}
                    placeholder={`Paste dedicated ${resolved.primary_provider.toUpperCase()} API key...`}
                    className="flex-1 min-w-[200px] h-9 px-3 rounded-lg border border-gray-200 bg-white text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleTestKey}
                    disabled={testingKey || !dedicatedKeyInput.trim()}
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-gray-300 bg-white hover:bg-gray-100 text-gray-800 text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {testingKey ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5 text-emerald-600" />}
                    <span>{testingKey ? 'Testing...' : 'Test Key'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveDedicatedKey(false)}
                    disabled={savingKey}
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#1a1a2e] hover:bg-[#e94560] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {savingKey ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    <span>Save Key</span>
                  </button>
                  {keyStatus.hasDedicatedKey && (
                    <button
                      type="button"
                      onClick={() => handleSaveDedicatedKey(true)}
                      disabled={savingKey}
                      className="h-9 px-2.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-xs font-bold cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                {testResult && (
                  <p className={`text-[11px] font-bold ${testResult.ok ? 'text-emerald-600' : 'text-red-600'}`}>
                    {testResult.ok ? '✓ ' : '✕ '}
                    {testResult.text}
                  </p>
                )}
              </div>

              {(() => {
                const primaryWarn = getModelAvailabilityWarning(resolved.primary_provider, resolved.primary_model);
                const fallbackWarn = getModelAvailabilityWarning(resolved.fallback_provider, resolved.fallback_model);
                const activeWarn = primaryWarn || fallbackWarn;
                if (!activeWarn) return null;
                return (
                  <div
                    className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      activeWarn.severity === 'error'
                        ? 'border-red-300 bg-red-50/90 text-red-900'
                        : 'border-amber-300 bg-amber-50/90 text-amber-900'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div className="text-xs leading-relaxed">
                        <p className="font-extrabold">
                          Model Warning ({activeWarn.model}): AI replies may fall back to plain search
                        </p>
                        <p className="opacity-90 mt-0.5">{activeWarn.reason}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        patchDraft({
                          ...(primaryWarn
                            ? {
                                primary_provider: primaryWarn.recommendedProvider,
                                primary_model: primaryWarn.recommendedModel,
                              }
                            : {}),
                          ...(fallbackWarn
                            ? {
                                fallback_provider: fallbackWarn.recommendedProvider,
                                fallback_model: fallbackWarn.recommendedModel,
                              }
                            : {}),
                        })
                      }
                      className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#1a1a2e] hover:bg-[#e94560] text-white text-xs font-bold cursor-pointer transition-colors"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Switch to {activeWarn.recommendedModel}</span>
                    </button>
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-700">Primary Provider</label>
                  <select
                    value={resolved.primary_provider}
                    onChange={(e) => {
                      const p = e.target.value;
                      const firstModel = TEXT_MODELS[p]?.[0] || '';
                      patchDraft({ primary_provider: p, primary_model: firstModel });
                    }}
                    className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs font-semibold uppercase"
                  >
                    {allProviderNames.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-700">Primary Model</label>
                  <select
                    value={resolved.primary_model}
                    onChange={(e) => patchDraft({ primary_model: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs font-semibold"
                  >
                    {primaryModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                    {!primaryModels.includes(resolved.primary_model) && (
                      <option value={resolved.primary_model}>{resolved.primary_model}</option>
                    )}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-700">Fallback Provider</label>
                  <select
                    value={resolved.fallback_provider}
                    onChange={(e) => {
                      const p = e.target.value;
                      const firstModel = TEXT_MODELS[p]?.[0] || '';
                      patchDraft({ fallback_provider: p, fallback_model: firstModel });
                    }}
                    className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs font-semibold uppercase"
                  >
                    {allProviderNames.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-700">Fallback Model</label>
                  <select
                    value={resolved.fallback_model}
                    onChange={(e) => patchDraft({ fallback_model: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs font-semibold"
                  >
                    {fallbackModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                    {!fallbackModels.includes(resolved.fallback_model) && (
                      <option value={resolved.fallback_model}>{resolved.fallback_model}</option>
                    )}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-700">
                  Daily Message Budget Cap (Cost Protection)
                </label>
                <input
                  type="number"
                  min={50}
                  max={50000}
                  value={resolved.daily_message_limit}
                  onChange={(e) =>
                    patchDraft({ daily_message_limit: Math.max(50, Number(e.target.value) || 500) })
                  }
                  className="w-40 h-10 px-3 rounded-xl border border-gray-200 text-xs font-bold"
                />
                <p className="text-[11px] text-gray-400">
                  Automatically switches to WhatsApp handoff if daily cap is reached.
                </p>
              </div>

              {/* Quota-Saving & High-Traffic Model Recommendations */}
              <div className="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200/80 space-y-1.5 text-[11px] text-emerald-950">
                <div className="font-extrabold uppercase tracking-wider text-[10px] text-emerald-800">
                  Best Quota-Saving &amp; Ultra-Fast Model Combos (Multi-Client Ready)
                </div>
                <div>
                  <strong>1. Best 100% Free &amp; Fastest:</strong> Primary <code>Groq (Llama 3.1 8B / 3.3 70B)</code> (~14,400 free req/day, ~0.4s) + Fallback <code>Gemini 2.5 Flash Lite</code> (~1,500 free req/day, ~1s).
                </div>
                <div>
                  <strong>2. Best Gemini-Only Free:</strong> Primary <code>Gemini 2.5 Flash Lite</code> + Fallback <code>Gemini 3 Flash Preview</code> (auto-failover on 429/503).
                </div>
                <div>
                  <strong>3. High-Traffic Ultra-Cheap Paid:</strong> Primary <code>DeepSeek / OpenRouter</code> + Fallback <code>Gemini 2.5 Flash Lite</code>. Built-in <strong>5-min DB Brain Cache + 3-min RAM Reply Cache + Fast-Router</strong> handles 70–85% turns with <strong>0 API calls</strong> &amp; <strong>0ms SEO impact</strong>.
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: SELF-TRAINING */}
          {activeTab === 'training' && (
            <div className="space-y-4">
              {/* Live Store Brain Snapshot (5-min Cached DB Memory) */}
              <div className="bg-white border border-gray-200 rounded-2xl p-4 space-y-3 shadow-2xs">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <h3 className="text-xs font-extrabold text-gray-900 uppercase tracking-wider">
                      Live Store Brain (Auto-Synced from DB · Cached 5 Min)
                    </h3>
                    <p className="text-[11px] text-gray-500">
                      Zero repeated DB hits during chats. Security &amp; core anti-hallucination rules stay built-in; customize store brain below.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => loadBrain(true)}
                      disabled={brainLoading}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-bold cursor-pointer"
                    >
                      {brainLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>Refresh DB Brain</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportTrainingPack}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export JSON</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyClaudePrompt}
                      disabled={copyingClaudePrompt}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 text-xs font-bold cursor-pointer disabled:opacity-60"
                    >
                      {copyingClaudePrompt ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>Claude AI Prompt</span>
                    </button>
                    <select
                      value={importMode}
                      onChange={(e) => setImportMode(e.target.value as 'replace' | 'merge' | 'append')}
                      title="Import mode when uploading JSON Brain file"
                      className="h-8 px-2.5 rounded-xl border border-emerald-200 bg-white text-emerald-800 text-[11px] font-bold cursor-pointer"
                    >
                      <option value="merge">Mode: Merge &amp; Upgrade</option>
                      <option value="replace">Mode: Replace All (Clean Old)</option>
                      <option value="append">Mode: Append New Only</option>
                    </select>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold cursor-pointer">
                      {importingPack ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      <span>{importingPack ? 'Importing...' : 'Import JSON'}</span>
                      <input
                        type="file"
                        accept=".json,application/json"
                        onChange={handleImportTrainingPack}
                        disabled={importingPack}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={handleClearAllTraining}
                      disabled={clearingTraining}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                        confirmClearArmed
                          ? 'bg-red-600 text-white border-red-700'
                          : 'bg-red-50 hover:bg-red-100 text-red-700 border-red-200'
                      }`}
                    >
                      {clearingTraining ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                      <span>{confirmClearArmed ? 'Confirm Clear All' : 'Clear All'}</span>
                    </button>
                  </div>
                </div>

                {brainProfile ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                    <div className="p-2.5 rounded-xl bg-gray-50 border border-gray-200/80">
                      <div className="text-gray-400 font-bold uppercase text-[9.5px]">Active Stock</div>
                      <div className="font-extrabold text-gray-900 mt-0.5">
                        {brainProfile.activeProductCount} items ({brainProfile.saleCount} on sale)
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-gray-50 border border-gray-200/80">
                      <div className="text-gray-400 font-bold uppercase text-[9.5px]">Active Seasons</div>
                      <div className="font-extrabold text-gray-900 mt-0.5">
                        {brainProfile.availableSeasons.length > 0
                          ? brainProfile.availableSeasons.join(', ')
                          : 'All-Season'}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-gray-50 border border-gray-200/80">
                      <div className="text-gray-400 font-bold uppercase text-[9.5px]">Price Range</div>
                      <div className="font-extrabold text-gray-900 mt-0.5">
                        {settings?.currency_symbol || 'Rs.'} {brainProfile.minPrice.toLocaleString()} –{' '}
                        {brainProfile.maxPrice.toLocaleString()}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-gray-50 border border-gray-200/80">
                      <div className="text-gray-400 font-bold uppercase text-[9.5px]">Size Range (By Unit)</div>
                      <div className="font-extrabold text-gray-900 mt-0.5 text-[10.5px] leading-snug" title={brainProfile.allSizes.join(', ')}>
                        {(() => {
                          const months = brainProfile.allSizes.filter((s) => /\d\s*m\b|month/i.test(s));
                          const years = brainProfile.allSizes.filter(
                            (s) => !/\d\s*m\b|month/i.test(s) && (/\d\s*y\b|year/i.test(s) || (/^\d{1,2}-\d{1,2}$/.test(s) && !/^(1[6-9]|2\d|3\d|4\d)/.test(s)))
                          );
                          const inches = brainProfile.allSizes.filter((s) => /\bin\b|^(1[6-9]|2\d|3\d|4[0-4])$/i.test(s));
                          const alpha = brainProfile.allSizes.filter((s) => /^(xxs|xs|s|m|l|xl|xxl|2xl|3xl)$/i.test(s.trim()));
                          const fmt = (a: string[]) => (a.length === 1 ? a[0] : `${a[0]}–${a[a.length - 1]}`);
                          const parts: string[] = [];
                          if (months.length) parts.push(`Mo: ${fmt(months)}`);
                          if (years.length) parts.push(`Yr: ${fmt(years)}`);
                          if (inches.length) parts.push(`In: ${fmt(inches)}`);
                          if (alpha.length) parts.push(fmt(alpha));
                          return parts.join(' · ') || 'Standard';
                        })()}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="h-14 rounded-xl bg-gray-100 animate-pulse" />
                )}

                {/* Brain Version History & 1-Click Rollback */}
                <div className="rounded-xl border border-gray-200/80 bg-gray-50/70 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] font-extrabold text-gray-700 uppercase tracking-wide">
                      JSON Brain Version History ({brainVersions.length})
                    </div>
                    <button
                      type="button"
                      onClick={handleSaveBrainSnapshot}
                      disabled={savingSnapshot}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-gray-200 hover:border-gray-400 text-[11px] font-bold text-gray-800 cursor-pointer disabled:opacity-50"
                    >
                      {savingSnapshot ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                      <span>{savingSnapshot ? 'Saving...' : 'Save Snapshot'}</span>
                    </button>
                  </div>
                  {brainVersions.length === 0 ? (
                    <p className="text-[11px] text-gray-500">
                      No snapshots saved yet — save a checkpoint before major training edits for 1-click rollback.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-36 overflow-y-auto">
                      {brainVersions.slice(0, 6).map((ver) => (
                        <div
                          key={ver.id}
                          className="flex items-center justify-between gap-2 bg-white px-2.5 py-1.5 rounded-lg border border-gray-200/80 text-[11px]"
                        >
                          <div className="min-w-0">
                            <span className="font-extrabold text-gray-900">v{ver.version_number}</span>{' '}
                            <span className="text-gray-600 truncate">{ver.label}</span>{' '}
                            <span className="text-gray-400">({ver.item_count} items)</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRestoreBrainVersion(ver.id, ver.version_number)}
                            disabled={restoringVersionId === ver.id}
                            className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-md border border-gray-200 hover:bg-gray-100 text-[10.5px] font-bold text-gray-800 cursor-pointer disabled:opacity-50"
                          >
                            {restoringVersionId === ver.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <RefreshCw className="w-3 h-3" />
                            )}
                            <span>Restore</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Drag & Drop Single-File JSON Brain Uploader */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingJson(true);
                  }}
                  onDragLeave={() => setIsDraggingJson(false)}
                  onDrop={async (e) => {
                    e.preventDefault();
                    setIsDraggingJson(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file && (/\.json$/i.test(file.name) || file.type === 'application/json')) {
                      await processImportJsonFile(file);
                    } else if (file) {
                      toast.error('Please drop a valid .json Store Brain file');
                    }
                  }}
                  className={`rounded-xl border-2 border-dashed p-3 text-center transition-all ${
                    isDraggingJson
                      ? 'border-emerald-500 bg-emerald-50/70 text-emerald-800'
                      : 'border-gray-200 bg-gray-50/40 text-gray-500 hover:border-gray-300'
                  }`}
                >
                  <div className="flex items-center justify-center gap-2 text-xs font-bold">
                    <Upload className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      {importingPack
                        ? 'Importing JSON Brain...'
                        : isDraggingJson
                        ? `Drop .json file to ${importMode.toUpperCase()} now!`
                        : `Drag & Drop Store Brain .json file here (Active Mode: ${
                            importMode === 'merge'
                              ? 'Merge & Upgrade'
                              : importMode === 'replace'
                              ? 'Replace All'
                              : 'Append New Only'
                          })`}
                    </span>
                  </div>
                </div>

                {/* Google Sheets 1-Click Auto-Sync */}
                <div className="pt-3 border-t border-gray-100 space-y-2">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="text-[11px] font-extrabold text-gray-700 inline-flex items-center gap-1.5">
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Google Sheets Auto-Sync (Share as &ldquo;Anyone with link → Viewer&rdquo;)</span>
                    </span>
                    <button
                      type="button"
                      onClick={handleDownloadCsvTemplate}
                      className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                    >
                      Download Sheet Template (.csv)
                    </button>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="url"
                      value={draft.google_sheet_url ?? settings?.assistant_config?.google_sheet_url ?? ''}
                      onChange={(e) => patchDraft({ google_sheet_url: e.target.value })}
                      placeholder="https://docs.google.com/spreadsheets/d/..."
                      className="flex-1 h-9 px-3 rounded-xl border border-gray-200 text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={handleSyncGoogleSheet}
                      disabled={syncingSheet}
                      className="inline-flex items-center justify-center gap-1.5 px-4 h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer shrink-0"
                    >
                      {syncingSheet ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>{syncingSheet ? 'Syncing...' : 'Sync from Sheet'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Smart Test Suite with Live Optimization Suggestions */}
              <div className="bg-white border border-gray-200 rounded-2xl p-4 space-y-3 shadow-2xs">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <h3 className="text-xs font-extrabold text-gray-900 uppercase tracking-wider">
                      Smart Live Test Suite &amp; Optimization Suggestions
                    </h3>
                    <p className="text-[11px] text-gray-500">
                      Tests greeting speed, security guard, guided funnel, seasonal truth, best sellers &amp; your saved test cases live.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRunSmartTestSuite}
                    disabled={runningTests}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#1a1a2e] hover:bg-[#e94560] text-white text-xs font-bold cursor-pointer"
                  >
                    {runningTests ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                    <span>{runningTests ? 'Running Tests...' : 'Run Smart Test Suite'}</span>
                  </button>
                </div>

                {testSuiteResults.length > 0 && (
                  <div className="divide-y divide-gray-100 border border-gray-200 rounded-xl overflow-hidden text-xs">
                    {testSuiteResults.map((r, idx) => (
                      <div key={idx} className="p-3 bg-white space-y-1">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                                r.passed
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-red-50 text-red-700 border border-red-200'
                              }`}
                            >
                              {r.passed ? 'PASS' : 'FAIL'}
                            </span>
                            <span className="font-bold text-gray-900">{r.label}</span>
                            <span className="text-[11px] text-gray-400 font-mono">
                              &ldquo;{r.prompt}&rdquo;
                            </span>
                          </div>
                          <span className="text-[10.5px] font-mono text-gray-500">
                            {r.ms}ms · {r.productsCount} cards
                          </span>
                        </div>
                        <p className="text-[11px] text-gray-600 line-clamp-2">{r.reply}</p>
                        {r.suggestion && (
                          <div className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200/80 rounded-lg px-2.5 py-1">
                            Tip: {r.suggestion}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-4 shadow-2xs">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <h2 className="text-sm font-extrabold text-gray-900">
                      Self-Training: Instructions, Roman Urdu Synonyms &amp; Q&amp;A
                    </h2>
                    <p className="text-xs text-gray-500">
                      Teach your salesman store-specific rules, broken spellings (`frok`, `hudi`, `jeas`), and approved replies.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleSeedSynonyms}
                    disabled={addingTraining}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold hover:bg-amber-100 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Load Roman Urdu Synonyms</span>
                  </button>
                </div>

                {/* Store Type Presets (1-click auto-train for any store niche — synced with AI Settings style) */}
                <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200 space-y-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-gray-600 block">
                    1-Click Store Type Preset (Auto-Trains Greeting, Quick Buttons &amp; Instructions)
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {[
                      {
                        label: 'Kids Clothing & Tracksuits',
                        quick_buttons: ['Boys', 'Girls', 'Tracksuits', 'Track Order'],
                        greeting: `Assalam-o-Alaikum! Welcome to ${settings?.store_name || 'our store'}. Kids ke liye kaunsa article ya age size dekhna hai?`,
                        instructions: 'Ask child age/size only when helpful. Show real in-stock sizes (2-3y to 11-12y) and suggest matching pieces gently.',
                      },
                      {
                        label: 'Denim, Jeans & Trousers',
                        quick_buttons: ['Jeans', 'Cargo Pants', 'Best Sellers', 'Track Order'],
                        greeting: `Assalam-o-Alaikum! Welcome to ${settings?.store_name || 'our store'}. Kaunsa fit ya waist size (28-36) dhoondh rahe hain?`,
                        instructions: 'Focus on waist size, fit (slim, straight, cargo, baggy), and fabric stretch. Never assume kids unless asked.',
                      },
                      {
                        label: 'Fashion & Apparel',
                        quick_buttons: ['New Arrivals', 'Best Sellers', 'Sale Items', 'Track Order'],
                        greeting: `Assalam-o-Alaikum! Welcome to ${settings?.store_name || 'our store'}. Aaj kya shopping karni hai?`,
                        instructions: 'Help shoppers find articles by category, color, and size (S/M/L/XL). Highlight live stock and size charts.',
                      },
                      {
                        label: 'Shoes & Footwear',
                        quick_buttons: ['New Arrivals', 'Best Sellers', 'Size Chart', 'Track Order'],
                        greeting: `Assalam-o-Alaikum! Welcome to ${settings?.store_name || 'our store'}. Kaunsa shoe style ya size chahiye?`,
                        instructions: 'Guide shoppers by EU/UK/US shoe size and style. Share Footwear Size Guide when asked.',
                      },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          patchDraft({
                            quick_buttons: preset.quick_buttons,
                            greeting: preset.greeting,
                            custom_instructions: preset.instructions,
                          });
                          toast.success(`Applied "${preset.label}" preset — click Save & Publish to make it live!`);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-white border border-gray-200 hover:border-[#e94560] hover:text-[#e94560] text-xs font-bold text-gray-700 shadow-2xs cursor-pointer transition-all"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Global Instructions Textarea */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-gray-700">
                      Editable Store Brain &amp; Salesman Training Prompt (Text / Markdown — Saved with Publish)
                    </label>
                    {brainProfile && (
                      <button
                        type="button"
                        onClick={() => {
                          const autoPrompt = [
                            `STORE IDENTITY: ${settings?.store_name || 'Our Store'} | Currency: ${settings?.currency_symbol || 'Rs.'}`,
                            `ACTIVE CATALOG: ${brainProfile.activeProductCount} in-stock products | Categories: ${brainProfile.categories.join(', ')}`,
                            `ACTIVE SEASONS: ${brainProfile.availableSeasons.join(', ') || 'All-Season'} (never promise out-of-season items)`,
                            `SIZE RANGE: ${brainProfile.allSizes.join(', ')} | PRICE RANGE: ${settings?.currency_symbol || 'Rs.'} ${brainProfile.minPrice} - ${brainProfile.maxPrice}`,
                            `SALESMAN FLOW: Reply in 1-2 short crisp sentences. Guide Gender/Audience -> Age/Size -> Category/Color -> Show 3 in-stock cards. Never repeat answered questions or dump unrelated categories.`,
                          ].join('\n');
                          patchDraft({ custom_instructions: autoPrompt });
                          toast.success('Auto-generated editable training prompt from live DB — edit freely & click Save & Publish!');
                        }}
                        className="text-[11px] font-bold text-[#e94560] hover:underline cursor-pointer"
                      >
                        Auto-Fill from Live DB
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={7}
                    value={draft.custom_instructions ?? resolved.custom_instructions}
                    onChange={(e) => patchDraft({ custom_instructions: e.target.value })}
                    placeholder="Paste or edit your store's salesman rules, tone, funnel steps, size guidance, policies, or custom skill instructions..."
                    className="w-full p-3 rounded-xl border border-gray-200 text-xs font-mono leading-relaxed"
                  />
                </div>

                {/* Add Rule / Synonym / Q&A / Test Case */}
                <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <select
                      value={newKind}
                      onChange={(e) => setNewKind(e.target.value as TrainingItem['kind'])}
                      className="h-9 px-2.5 rounded-lg border border-gray-200 bg-white text-xs font-bold"
                    >
                      <option value="synonym">Synonym (Spelling → Real Word)</option>
                      <option value="qa">Approved Q&amp;A Example</option>
                      <option value="instruction">Sales Rule / Instruction</option>
                      <option value="test_case">Test Question</option>
                    </select>
                    <input
                      type="text"
                      value={newInput}
                      onChange={(e) => setNewInput(e.target.value)}
                      placeholder={
                        newKind === 'synonym'
                          ? 'Misspellings (e.g. hudi, hoody)'
                          : 'Customer question or rule topic'
                      }
                      className="h-9 px-3 rounded-lg border border-gray-200 bg-white text-xs"
                    />
                    <input
                      type="text"
                      value={newOutput}
                      onChange={(e) => setNewOutput(e.target.value)}
                      placeholder={
                        newKind === 'synonym'
                          ? 'Real catalog word (e.g. hoodie)'
                          : 'Ideal salesman reply / rule detail'
                      }
                      className="h-9 px-3 rounded-lg border border-gray-200 bg-white text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddTraining}
                    disabled={addingTraining}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1a1a2e] hover:bg-[#e94560] text-white text-xs font-bold cursor-pointer"
                  >
                    {addingTraining ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                    <span>Add Training Item</span>
                  </button>
                </div>

                {/* Saved Items List */}
                {trainingLoading ? (
                  <div className="h-24 rounded-xl bg-gray-100 animate-pulse" />
                ) : trainingItems.length === 0 ? (
                  <div className="text-center py-8 text-xs text-gray-400">
                    No training items yet. Click &ldquo;Load Roman Urdu Synonyms&rdquo; or add your first rule above.
                  </div>
                ) : (
                  <div className="divide-y divide-gray-100 border border-gray-200 rounded-xl overflow-hidden">
                    {trainingItems.map((item) => (
                      <div
                        key={item.id}
                        className="p-3 bg-white hover:bg-gray-50/70"
                      >
                        {editingTrainingId === item.id ? (
                          <div className="space-y-2">
                            <div className="flex items-center gap-2">
                              <span className="inline-block px-2 py-0.5 rounded-full text-[9.5px] font-extrabold uppercase bg-gray-100 text-gray-600">
                                {item.kind}
                              </span>
                              <span className="text-[11px] font-bold text-gray-400">Editing item</span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <textarea
                                rows={2}
                                value={editTrainingInput}
                                onChange={(e) => setEditTrainingInput(e.target.value)}
                                placeholder="Question / trigger / synonyms..."
                                className="w-full p-2 rounded-lg border border-gray-300 text-xs font-semibold resize-y"
                              />
                              <textarea
                                rows={2}
                                value={editTrainingOutput}
                                onChange={(e) => setEditTrainingOutput(e.target.value)}
                                placeholder="Real answer / rule / mapped word..."
                                className="w-full p-2 rounded-lg border border-gray-300 text-xs resize-y"
                              />
                            </div>
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingTrainingId(null)}
                                disabled={savingTrainingEdit}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 text-[11px] font-bold cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                                <span>Cancel</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSaveTrainingEdit(item.id)}
                                disabled={savingTrainingEdit}
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-60"
                              >
                                {savingTrainingEdit ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                                <span>Save</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <span className="inline-block px-2 py-0.5 rounded-full text-[9.5px] font-extrabold uppercase bg-gray-100 text-gray-600 mr-2">
                                {item.kind}
                              </span>
                              <span className="text-xs font-bold text-gray-900">{item.input_text}</span>
                              {item.output_text && (
                                <span className="text-xs text-gray-500"> → {item.output_text}</span>
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingTrainingId(item.id);
                                  setEditTrainingInput(item.input_text || '');
                                  setEditTrainingOutput(item.output_text || '');
                                }}
                                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-800 hover:bg-gray-100 cursor-pointer"
                                title="Edit manually"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteTraining(item.id)}
                                className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                title="Delete"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 6: CHATS REVIEW */}
          {activeTab === 'chats' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-5 bg-white border border-gray-200 rounded-2xl p-4 space-y-2">
                <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                  <span className="text-xs font-extrabold uppercase text-gray-600">
                    Recent Sessions ({sessions.length})
                  </span>
                  <button
                    type="button"
                    onClick={loadChats}
                    className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${chatsLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>
                {sessions.length === 0 ? (
                  <div className="py-10 text-center text-xs text-gray-400">
                    No customer chats logged yet.
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-[420px] overflow-y-auto">
                    {sessions.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => openSession(s.id)}
                        className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer ${
                          selectedSessionId === s.id
                            ? 'border-[#e94560] bg-[#e94560]/5'
                            : 'border-gray-200 hover:bg-gray-50'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs font-bold text-gray-900">
                          <span>{s.customer_name || `Visitor ${s.visitor_id.slice(0, 6)}`}</span>
                          {s.handoff_triggered && (
                            <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">
                              WhatsApp
                            </span>
                          )}
                        </div>
                        <div className="text-[10.5px] text-gray-400 mt-0.5 truncate">
                          {s.page_path || '/'} · Cart adds: {s.add_to_cart_count}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="md:col-span-7 bg-white border border-gray-200 rounded-2xl p-4 space-y-3">
                <h3 className="text-xs font-extrabold uppercase text-gray-600 pb-2 border-b border-gray-100">
                  Transcript &amp; Quality Review
                </h3>
                {!selectedSessionId ? (
                  <div className="py-12 text-center text-xs text-gray-400">
                    Select a session to inspect messages and flag wrong answers.
                  </div>
                ) : sessionMessages.length === 0 ? (
                  <div className="py-12 text-center text-xs text-gray-400">No messages in this session.</div>
                ) : (
                  <div className="space-y-2.5 max-h-[420px] overflow-y-auto">
                    {sessionMessages.map((m) => (
                      <div
                        key={m.id}
                        className={`p-3 rounded-xl border text-xs ${
                          m.role === 'user'
                            ? 'bg-gray-50 border-gray-200'
                            : m.marked_wrong
                            ? 'bg-red-50/70 border-red-200'
                            : 'bg-white border-gray-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="font-extrabold uppercase text-[10px] text-gray-500">
                            {m.role} {m.model ? `· ${m.model}` : ''}
                          </span>
                          {m.role === 'assistant' && (
                            <button
                              type="button"
                              onClick={() => handleMarkWrong(m)}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                                m.marked_wrong
                                  ? 'bg-red-600 text-white'
                                  : 'bg-gray-100 text-gray-600 hover:bg-red-50 hover:text-red-600'
                              }`}
                            >
                              <AlertCircle className="w-3 h-3" />
                              {m.marked_wrong ? 'Marked Wrong' : 'Mark Wrong'}
                            </button>
                          )}
                        </div>
                        <p className="text-gray-800 whitespace-pre-wrap">{m.content}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 7: REPORTS & AUTO-LEARNING INSIGHTS */}
          {activeTab === 'reports' && (
            <div className="space-y-4">
              {/* Performance Intelligence Header + 1-Click Export Insights to JSON Brain */}
              <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5 text-xs">
                  <span className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-extrabold">
                    Satisfaction: {stats.satisfactionPct !== null ? `${stats.satisfactionPct}%` : '—'}
                  </span>
                  <span className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-extrabold">
                    Cart Rate: {stats.cartConversionPct}%
                  </span>
                  <span className="px-3 py-1.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-800 font-extrabold">
                    0-Cost Fast-Router: {stats.fastRouterPct}%
                  </span>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={loadChats}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-bold cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${chatsLoading ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const insightsPack = {
                        version: 1,
                        exported_from: 'reports_insights',
                        store_name: settings?.store_name || 'Store',
                        stats,
                        top_shopper_questions: trendingQueries,
                        top_recommended_products: topRecommendedProducts,
                        top_entry_pages: topEntryPages,
                        disliked_or_flagged: recentDislikeFeedback,
                        training_items: trendingQueries.map((q) => ({
                          kind: 'qa',
                          title: `Top Shopper Question (${q.count}x)`,
                          input_text: q.text,
                          output_text: '',
                          active: true,
                        })),
                      };
                      const blob = new Blob([JSON.stringify(insightsPack, null, 2)], { type: 'application/json' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `ai-shopper-insights-${new Date().toISOString().slice(0, 10)}.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                      toast.success('Shopper Insights exported (.json) — edit with Claude & drag-drop into Training!');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gray-900 hover:bg-[#e94560] text-white text-xs font-bold cursor-pointer transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export Insights JSON</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {[
                  { label: 'Total Chats', value: stats.totalChats },
                  { label: 'Unique Shoppers', value: stats.uniqueVisitors },
                  { label: 'Products Suggested', value: stats.productsRecommended },
                  { label: 'Add to Carts', value: stats.addToCarts },
                  { label: 'Orders from Chat', value: stats.ordersFromChat },
                  { label: 'WhatsApp Handoffs', value: stats.whatsappHandoffs },
                  { label: 'Thumbs Up', value: stats.thumbsUp },
                  { label: 'Thumbs Down', value: stats.thumbsDown },
                  { label: 'Marked Wrong', value: stats.markedWrong },
                  { label: 'Tokens Used', value: stats.totalTokens.toLocaleString() },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="bg-white border border-gray-200 rounded-2xl p-4 shadow-2xs space-y-1"
                  >
                    <span className="text-[11px] font-bold text-gray-500 block">{kpi.label}</span>
                    <span className="text-2xl font-black text-gray-900">{kpi.value}</span>
                  </div>
                ))}
              </div>

              {/* Visitor Intelligence: Top Recommended Products + Top Entry Pages + Dislike Feedback */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white border border-gray-200 rounded-2xl p-4 space-y-3 shadow-2xs">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-gray-700">
                    Top Recommended Articles &amp; Visitor Pages
                  </h3>
                  {topRecommendedProducts.length > 0 ? (
                    <div className="space-y-1.5">
                      {topRecommendedProducts.map((p, i) => (
                        <div key={i} className="flex items-center justify-between gap-2 text-xs py-1 border-b last:border-b-0 border-gray-100">
                          <span className="font-semibold text-gray-800 truncate">{p.name}</span>
                          <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 font-extrabold text-[10px] shrink-0">
                            {p.count}× shown
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-gray-400 py-3">No product recommendations logged yet.</div>
                  )}
                  {topEntryPages.length > 0 && (
                    <div className="pt-2 border-t border-gray-100 space-y-1">
                      <span className="text-[10px] font-extrabold uppercase text-gray-400">Where Visitors Open AI</span>
                      <div className="flex flex-wrap gap-1.5">
                        {topEntryPages.map((ep, i) => (
                          <span
                            key={i}
                            className="px-2.5 py-1 rounded-lg bg-gray-50 border border-gray-200 text-[11px] font-bold text-gray-700"
                          >
                            {ep.page} <span className="text-[#e94560]">({ep.count})</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="bg-white border border-gray-200 rounded-2xl p-4 space-y-3 shadow-2xs">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-red-600">
                    Dislikes &amp; Customer Issue Feedback ({recentDislikeFeedback.length})
                  </h3>
                  {recentDislikeFeedback.length === 0 ? (
                    <div className="py-8 text-center text-xs text-emerald-600 font-bold">
                      Zero dislikes or flagged issues — assistant quality is clean!
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                      {recentDislikeFeedback.map((fb) => (
                        <div
                          key={fb.id}
                          className="p-2.5 rounded-xl bg-red-50/50 border border-red-200/70 space-y-1.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-[10px] font-extrabold">
                              {fb.note || 'Disliked Reply'}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setNewKind('instruction');
                                setNewInput(fb.note || 'Fix disliked reply');
                                setNewOutput('');
                                setActiveTab('training');
                                toast.info('Loaded into Training tab — add a rule to prevent this issue!');
                              }}
                              className="text-[10.5px] font-extrabold text-[#e94560] hover:underline cursor-pointer"
                            >
                              + Fix in Training
                            </button>
                          </div>
                          <p className="text-[11px] text-gray-700 line-clamp-2">{fb.content}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Daily Auto-Learning: Top Customer Questions -> 1-Click Train */}
              <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-3 shadow-2xs">
                <div>
                  <h3 className="text-sm font-extrabold text-gray-900">
                    Top Shopper Questions (Auto-Learned from Chats)
                  </h3>
                  <p className="text-xs text-gray-500">
                    See what shoppers ask most frequently and turn any question into permanent AI training in 1 click.
                  </p>
                </div>
                {trendingQueries.length === 0 ? (
                  <div className="py-6 text-center text-xs text-gray-400">
                    Customer questions will appear here automatically as shoppers chat.
                  </div>
                ) : (
                  <div className="divide-y divide-gray-100 border border-gray-200 rounded-xl overflow-hidden">
                    {trendingQueries.map((q, idx) => (
                      <div
                        key={idx}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white hover:bg-gray-50/70"
                      >
                        <div className="min-w-0 flex items-center gap-2.5">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
                            {q.count}×
                          </span>
                          <span className="text-xs font-semibold text-gray-800 truncate">{q.text}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setNewKind('qa');
                            setNewInput(q.text);
                            setNewOutput('');
                            setActiveTab('training');
                            toast.info('Question loaded into Training tab — write your ideal reply & click Add!');
                          }}
                          className="shrink-0 px-2.5 py-1 rounded-lg bg-[#1a1a2e] hover:bg-[#e94560] text-white text-[10.5px] font-bold cursor-pointer"
                        >
                          + Train as Q&amp;A
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
          {/* TAB: IMPROVE & SEARCHES (One-Click Self-Training) */}
          {activeTab === 'improve' && (
            <AssistantImprovePanel onTrainingUpdated={() => void loadTraining()} />
          )}
        </div>

        {/* Right Side: Live Preview */}
        {showPreview && (
          <div className="lg:col-span-5">
            <AssistantLivePreview
              config={resolved}
              currencySymbol={settings?.currency_symbol || 'Rs.'}
            />
          </div>
        )}
      </div>

      <BrainImportPreviewModal
        open={Boolean(pendingImport)}
        fileName={pendingImport?.fileName || ''}
        importMode={importMode}
        diff={pendingImport?.diff || null}
        applying={importingPack}
        onClose={() => setPendingImport(null)}
        onConfirm={confirmImportJsonFile}
      />
    </div>
  );
}

export default function AdminAIAssistantPage() {
  return (
    <Suspense fallback={<div className="h-40 rounded-2xl bg-gray-100 animate-pulse" />}>
      <AdminAIAssistantInner />
    </Suspense>
  );
}
