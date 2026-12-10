import { getEmailTemplate } from '@/lib/services/emailTemplates';
import { getAdminSettings } from '@/lib/services/settings';
import { buildVariables, replaceVariables, renderOrderItemsTable, type EmailVariableData } from './variables';
import { getDefaultTemplate } from './defaults/getDefaultTemplate';
import { resolveEmailTheme } from './theme';
import { sendEmail } from './sendEmail';
import type { CartItem, StoreSettings } from '@/lib/types';

export async function sendTemplatedEmail(
  emailType: string,
  to: string,
  data: Omit<EmailVariableData, 'settings'> & { settings?: Partial<StoreSettings> }
): Promise<{ success: boolean; skipped?: boolean; error?: string }> {
  try {
    // 1. Fetch template from database
    const template = await getEmailTemplate(emailType);
    if (!template) {
      console.error(`[Email] Template for type '${emailType}' not found in database.`);
      return { success: false, error: `Template not found: ${emailType}` };
    }

    // 2. Always fetch fresh admin settings if not explicitly passed
    let settings = data.settings;
    if (!settings) {
      try {
        settings = await getAdminSettings();
      } catch {
        const { supabaseAdmin } = await import('@/lib/supabase/admin');
        const { data: s } = await supabaseAdmin.from('store_settings').select('*').limit(1).single();
        settings = (s || {}) as Partial<StoreSettings>;
      }
    }

    // Check settings toggle + template.enabled consistently
    let isEnabledInSettings: boolean;
    if (emailType === 'abandoned_cart') {
      isEnabledInSettings = settings?.abandoned_cart_email_enabled === true;
    } else if (emailType === 'admin_abandoned_cart') {
      isEnabledInSettings =
        settings?.abandoned_cart_admin_notify === true ||
        settings?.email_notifications?.admin_abandoned_cart === true;
    } else if (settings?.email_notifications && emailType in settings.email_notifications) {
      isEnabledInSettings = settings.email_notifications[emailType] === true;
    } else {
      isEnabledInSettings = !emailType.startsWith('admin_');
    }

    if (!template.enabled || !isEnabledInSettings) {
      console.log(
        `[Email] Notification type '${emailType}' is disabled (template: ${template.enabled}, settings: ${isEnabledInSettings}). Skipping.`
      );
      return { success: false, skipped: true };
    }

    const mergedData: EmailVariableData = { ...data, settings };

    // 3. Build variable mappings
    const variables = await buildVariables(emailType, mergedData);

    // 4. Pre-render order items table if items are present
    if (data.order?.items) {
      variables.order_items_html = renderOrderItemsTable(
        data.order.items as CartItem[],
        settings.currency_symbol,
        variables.site_url,
        resolveEmailTheme(settings)
      );
    }

    // 5. Resolve Subject Line
    const subject = replaceVariables(template.subject, variables);

    // 6. Resolve HTML Body (custom vs default fallback)
    let html: string;
    if (template.custom_html) {
      html = replaceVariables(template.custom_html, variables);
    } else {
      html = getDefaultTemplate(emailType, variables);
    }

    // 7. Dispatch via core sender
    return await sendEmail({ to, subject, html });
  } catch (error: unknown) {
    console.error(`[Email] sendTemplatedEmail failed for '${emailType}':`, error);
    return { success: false, error: error instanceof Error ? error.message : 'Templated send failed' };
  }
}
