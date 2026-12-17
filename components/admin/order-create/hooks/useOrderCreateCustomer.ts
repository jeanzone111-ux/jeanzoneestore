'use client';

import { useState, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { CustomerSearchResult } from '../OrderCreateCustomerSection';
import { useSingleFlightAction } from '@/lib/hooks/useSingleFlightAction';

export function useOrderCreateCustomer() {
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerCity, setCustomerCity] = useState('');

  // Customer search states
  const [customerSearchQuery, setCustomerSearchQuery] = useState('');
  const [customerResults, setCustomerResults] = useState<CustomerSearchResult[]>([]);
  const [isCustomerDropdownOpen, setIsCustomerDropdownOpen] = useState(false);
  const [isSearchingCustomer, setIsSearchingCustomer] = useState(false);
  const searchRequestRef = useRef(0);
  const { isBusy: isSelectingCustomer, run: runSelect } = useSingleFlightAction();

  // Search customer by phone or name
  const searchCustomer = async (query: string) => {
    const requestId = ++searchRequestRef.current;
    if (!query.trim()) {
      setCustomerResults([]);
      setIsCustomerDropdownOpen(false);
      setIsSearchingCustomer(false);
      return;
    }
    setIsSearchingCustomer(true);
    try {
      const supabase = createClient();
      const { data } = await supabase
        .from('customers')
        .select('id, name, phone, email')
        .or(`phone.ilike.%${query}%,name.ilike.%${query}%`)
        .is('deleted_at', null)
        .limit(5);
      if (requestId !== searchRequestRef.current) return;
      setCustomerResults(data || []);
      setIsCustomerDropdownOpen(data != null && data.length > 0);
    } catch (err) {
      console.error(err);
    } finally {
      if (requestId === searchRequestRef.current) setIsSearchingCustomer(false);
    }
  };

  const handleCustomerSelect = async (c: CustomerSearchResult) => {
    await runSelect(`select-customer:${c.id || c.phone || 'unknown'}`, async () => {
      setCustomerName(c.name || '');
      setCustomerPhone(c.phone || '');
      try {
        const supabase = createClient();
        let query = supabase
          .from('orders')
          .select('notes')
          .not('notes', 'is', null)
          .order('created_at', { ascending: false })
          .limit(1);
        if (c.id) {
          query = query.eq('customer_id', c.id);
        } else if (c.phone) {
          query = query.eq('customer_phone', c.phone);
        } else {
          setCustomerSearchQuery('');
          setCustomerResults([]);
          setIsCustomerDropdownOpen(false);
          return;
        }
        const { data: lastOrder } = await query.maybeSingle();
        if (lastOrder?.notes) {
          const addr = lastOrder.notes.match(/Address:\s*(.+)/i);
          const city = lastOrder.notes.match(/City:\s*(.+)/i);
          if (addr) setCustomerAddress(addr[1].trim());
          if (city) setCustomerCity(city[1].trim());
        }
      } catch (err) {
        console.error(err);
      }
      setCustomerSearchQuery('');
      setCustomerResults([]);
      setIsCustomerDropdownOpen(false);
    });
  };

  return {
    customerName,
    setCustomerName,
    customerPhone,
    setCustomerPhone,
    customerAddress,
    setCustomerAddress,
    customerCity,
    setCustomerCity,
    customerSearchQuery,
    setCustomerSearchQuery,
    customerResults,
    isCustomerDropdownOpen,
    setIsCustomerDropdownOpen,
    isSearchingCustomer,
    isSelectingCustomer,
    searchCustomer,
    handleCustomerSelect,
  };
}
