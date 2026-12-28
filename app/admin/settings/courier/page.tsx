import React from 'react';
import CourierManager from '@/components/admin/CourierManager';
import { getAdminSettings } from '@/lib/services/settings';

export const revalidate = 0;

export default async function CourierSettingsPage() {
  const settings = await getAdminSettings();

  return (
    <CourierManager settings={settings} />
  );
}
