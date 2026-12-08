export function wrapLayout(content: string, vars: Record<string, string>, title: string): string {
  const brandName = vars.brand_name || process.env.NEXT_PUBLIC_BRAND_NAME || 'Your Store';
  const siteUrl = vars.site_url || '';
  const primaryColor = vars.primary_color || '#0f172a';
  const accentColor = vars.accent_color || '#e94560';
  const headerBarBg = vars.header_top_bar_bg || primaryColor;
  const pageBg = vars.page_bg_color || '#f1f5f9';
  const surfaceBg = vars.surface_bg_color || '#ffffff';
  const borderColor = vars.border_color || '#e2e8f0';
  const textPrimary = vars.text_primary_color || '#1e293b';
  const textHeading = vars.text_heading_color || primaryColor;
  const footerBg = vars.footer_bg_color || '#f8fafc';
  const footerText = vars.footer_text_color || '#64748b';
  const cardRadius = vars.card_radius || '16px';
  const colorScheme = vars.color_scheme || 'light only';
  const supportEmail = vars.support_email || vars.contact_email || '';

  const logoHtml = vars.logo_url
    ? `<a href="${siteUrl}" target="_blank" style="display: inline-block; text-decoration: none; background: transparent !important;">
        <img src="${vars.logo_url}" alt="${brandName}" style="max-height: 58px; max-width: 210px; width: auto; height: auto; border: 0; outline: none; display: block; margin: 0 auto; background: transparent !important;" />
       </a>`
    : `<a href="${siteUrl}" target="_blank" style="color: ${textHeading}; text-decoration: none;">
        <h1 style="margin: 0; color: ${textHeading}; font-size: 24px; font-weight: 800; letter-spacing: -0.5px;">${brandName}</h1>
       </a>`;

  return `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="utf-8">
        <title>${title}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <meta name="color-scheme" content="${colorScheme}">
        <meta name="supported-color-schemes" content="${colorScheme}">
        <style>
          :root { color-scheme: ${colorScheme}; supported-color-schemes: ${colorScheme}; }
          .email-product-title { white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; }
          @media only screen and (max-width: 600px) {
            .email-outer-table { padding: 10px 6px !important; }
            .email-container-table { width: 100% !important; border-radius: 12px !important; }
            .email-header-cell { padding: 20px 16px 16px 16px !important; }
            .email-content-cell { padding: 20px 16px !important; }
            .email-footer-cell { padding: 20px 16px !important; }
            .email-cta-btn { display: block !important; width: 100% !important; box-sizing: border-box !important; text-align: center !important; padding-left: 16px !important; padding-right: 16px !important; }
            .summary-col { display: block !important; width: 100% !important; padding: 12px 0 !important; border-left: none !important; border-top: 1px solid ${borderColor} !important; }
          }
        </style>
      </head>
      <body style="margin: 0; padding: 0; background-color: ${pageBg}; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased;">
        <table width="100%" border="0" cellspacing="0" cellpadding="0" class="email-outer-table" style="background-color: ${pageBg}; padding: 28px 10px;">
          <tr>
            <td align="center">
              <table width="100%" border="0" cellspacing="0" cellpadding="0" class="email-container-table" style="max-width: 600px; background-color: ${surfaceBg}; border-radius: ${cardRadius}; border: 1px solid ${borderColor}; overflow: hidden; box-shadow: 0 6px 24px -4px rgba(0, 0, 0, 0.06); margin: 0 auto;">
                <!-- Brand Accent Top Strip (Theme Customizer Linked) -->
                <tr>
                  <td style="height: 5px; line-height: 5px; font-size: 0; background: linear-gradient(90deg, ${headerBarBg} 0%, ${primaryColor} 50%, ${accentColor} 100%); background-color: ${headerBarBg};">&nbsp;</td>
                </tr>
                <!-- Header (clean theme surface, transparent PNG logo, zero black/white box) -->
                <tr>
                  <td class="email-header-cell" style="padding: 24px 24px 18px 24px; background-color: ${surfaceBg}; border-bottom: 1px solid ${borderColor}; text-align: center;">
                    ${logoHtml}
                  </td>
                </tr>
                <!-- Content -->
                <tr>
                  <td class="email-content-cell" style="padding: 28px 24px; color: ${textPrimary}; font-size: 15px; line-height: 1.6; text-align: left;">
                    ${content}
                  </td>
                </tr>
                <!-- Footer -->
                <tr>
                  <td class="email-footer-cell" style="padding: 22px 24px 26px 24px; border-top: 1px solid ${borderColor}; background-color: ${footerBg}; text-align: center; color: ${footerText}; font-size: 13px; line-height: 1.5;">
                    <p style="margin: 0 0 6px 0; font-weight: 800; color: ${textHeading}; font-size: 14px;">${brandName}</p>
                    ${siteUrl ? `<p style="margin: 0 0 8px 0;"><a href="${siteUrl}" target="_blank" style="color: ${primaryColor}; text-decoration: none; font-weight: 700;">Visit Online Store &rarr;</a></p>` : ''}
                    ${vars.whatsapp_url ? `
                    <p style="margin: 0 0 8px 0;">
                      <a href="${vars.whatsapp_url}" target="_blank" style="color: #16a34a; text-decoration: none; font-weight: 700;">
                        💬 WhatsApp Support: ${vars.whatsapp_number ? `+${vars.whatsapp_number}` : 'Chat with Us'} &rarr;
                      </a>
                    </p>` : ''}
                    ${supportEmail ? `<p style="margin: 0 0 10px 0;">Need help? Contact us at <a href="mailto:${supportEmail}" style="color: ${primaryColor}; text-decoration: none; font-weight: 600;">${supportEmail}</a></p>` : ''}
                    <p style="margin: 0; font-size: 11px; color: ${footerText}; opacity: 0.85;">&copy; ${vars.current_year || new Date().getFullYear()} ${brandName}. All rights reserved.</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
    </html>
  `;
}

export function getCTAButton(
  text: string,
  url: string,
  customBg?: string,
  customText?: string,
  borderRadius = '10px'
): string {
  const bg = customBg || '#0f172a';
  const color = customText || '#ffffff';
  return `
    <div style="margin: 22px 0; text-align: center;">
      <a href="${url}" target="_blank" class="email-cta-btn" style="background-color: ${bg}; color: ${color}; padding: 13px 30px; border-radius: ${borderRadius}; font-weight: 700; font-size: 14px; text-decoration: none; display: inline-block; letter-spacing: 0.2px; box-shadow: 0 3px 8px rgba(0,0,0,0.08);">
        ${text}
      </a>
    </div>
  `;
}

export function getWhatsAppButton(
  text: string,
  url: string,
  subtitle?: string,
  borderRadius = '10px'
): string {
  return `
    <div style="margin: 18px 0; text-align: center;">
      <a href="${url}" target="_blank" class="email-cta-btn" style="background-color: #25D366; color: #ffffff; padding: 13px 28px; border-radius: ${borderRadius}; font-weight: 700; font-size: 14px; text-decoration: none; display: inline-block; letter-spacing: 0.2px; box-shadow: 0 3px 8px rgba(37,211,102,0.22);">
        <span style="font-size: 16px; vertical-align: middle; margin-right: 6px;">💬</span>
        <span style="vertical-align: middle;">${text}</span>
      </a>
      ${subtitle ? `<p style="margin: 8px 0 0 0; font-size: 12px; color: #64748b;">${subtitle}</p>` : ''}
    </div>
  `;
}

export interface OrderSummaryOptions {
  title?: string;
  showTotals?: boolean;
  showAddress?: boolean;
}

export function getOrderSummary(vars: Record<string, string>, opts: OrderSummaryOptions = {}): string {
  if (!vars.order_items_html) return '';

  const textHeading = vars.text_heading_color || vars.primary_color || '#0f172a';
  const priceColor = vars.price_color || vars.primary_color || '#0f172a';
  const textPrimary = vars.text_primary_color || '#1e293b';
  const textSecondary = vars.text_secondary_color || '#64748b';
  const subtleBg = vars.subtle_bg_color || '#f8fafc';
  const borderColor = vars.border_color || '#e2e8f0';

  const showTotals = opts.showTotals !== false;
  const showAddress = opts.showAddress !== false && Boolean((vars['shipping_address.full'] || '').trim());

  return `
    <div style="margin-top: 26px; border-top: 2px solid ${borderColor}; padding-top: 20px;">
      <h3 style="margin: 0 0 14px 0; color: ${textHeading}; font-size: 16px; font-weight: 800; letter-spacing: -0.2px;">${opts.title || 'Order Breakdown'}</h3>
      <table width="100%" border="0" cellspacing="0" cellpadding="0" style="border-collapse: collapse; table-layout: fixed; width: 100%;">
        <thead>
          <tr style="border-bottom: 2px solid ${borderColor}; text-align: left; font-size: 11px; color: ${textSecondary}; text-transform: uppercase; letter-spacing: 0.6px;">
            <th colspan="2" style="padding-bottom: 8px;">Product</th>
            <th colspan="2" style="padding-bottom: 8px; text-align: right; white-space: nowrap;">Qty &middot; Price</th>
          </tr>
        </thead>
        <tbody>
          ${vars.order_items_html || ''}
        </tbody>
      </table>

      ${showTotals ? `
      <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-top: 14px; font-size: 14px; color: ${textSecondary};">
        ${vars.order_subtotal ? `
        <tr>
          <td style="padding: 5px 0;">Subtotal</td>
          <td style="padding: 5px 0; text-align: right; font-weight: 600; color: ${textPrimary};">${vars.order_subtotal}</td>
        </tr>` : ''}
        ${vars.order_discount_fee ? `
        <tr>
          <td style="padding: 5px 0; color: #16a34a;">Discount</td>
          <td style="padding: 5px 0; text-align: right; color: #16a34a; font-weight: 600;">${vars.order_discount_fee}</td>
        </tr>` : ''}
        ${vars.order_shipping_fee ? `
        <tr>
          <td style="padding: 5px 0;">Shipping Fee</td>
          <td style="padding: 5px 0; text-align: right; font-weight: 600; color: ${textPrimary};">${vars.order_shipping_fee}</td>
        </tr>` : ''}
        <tr style="font-weight: 800; color: ${priceColor}; font-size: 16px; border-top: 1.5px solid ${borderColor};">
          <td style="padding: 12px 0 6px 0; color: ${textHeading};">Total (PKR)</td>
          <td style="padding: 12px 0 6px 0; text-align: right; color: ${priceColor}; font-size: 17px;">${vars.order_total}</td>
        </tr>
      </table>` : ''}

      ${showAddress ? `
      <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-top: 18px; background-color: ${subtleBg}; border: 1px solid ${borderColor}; border-radius: 12px; padding: 16px;">
        <tr>
          <td width="50%" valign="top" style="padding: 4px 12px 4px 4px;" class="summary-col">
            <h4 style="margin: 0 0 6px 0; color: ${textSecondary}; font-size: 11px; text-transform: uppercase; letter-spacing: 1px; font-weight: 700;">Shipping Address</h4>
            <p style="margin: 0; color: ${textPrimary}; font-size: 13px; line-height: 1.5; font-weight: 500;">
              ${vars['shipping_address.full'] || ''}
            </p>
          </td>
          <td width="50%" valign="top" style="padding: 4px 4px 4px 12px; border-left: 1px solid ${borderColor};" class="summary-col">
            <h4 style="margin: 0 0 6px 0; color: ${textSecondary}; font-size: 11px; text-transform: uppercase; letter-spacing: 1px; font-weight: 700;">Payment Method</h4>
            <p style="margin: 0; color: ${textPrimary}; font-size: 13px; line-height: 1.5; font-weight: 600;">
              ${vars.order_payment_method || 'Cash on Delivery (COD)'}
            </p>
          </td>
        </tr>
      </table>` : ''}
    </div>
  `;
}
