import React from 'react';
import ToggleSwitch from '@/components/common/ToggleSwitch';

interface PostExSyncRulesProps {
  productCheck: string;
  setProductCheck: (val: string) => void;
  skuCheck: string;
  setSkuCheck: (val: string) => void;
  weightCheck: string;
  setWeightCheck: (val: string) => void;
  piecesCheck: string;
  setPiecesCheck: (val: string) => void;
  codCheck: string;
  setCodCheck: (val: string) => void;
  notesCheck: string;
  setNotesCheck: (val: string) => void;
  autoDownloadLabel: boolean;
  setAutoDownloadLabel: (val: boolean) => void;
  disabled?: boolean;
}

export default function PostExSyncRules({
  productCheck,
  setProductCheck,
  skuCheck,
  setSkuCheck,
  weightCheck,
  setWeightCheck,
  piecesCheck,
  setPiecesCheck,
  codCheck,
  setCodCheck,
  notesCheck,
  setNotesCheck,
  autoDownloadLabel,
  setAutoDownloadLabel,
  disabled = false,
}: PostExSyncRulesProps) {
  return (
    <div className="pt-5 border-t border-gray-200 dark:border-gray-700">
      <h4 className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider mb-4">Sync & Print Rules</h4>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="flex items-start gap-3 p-3 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-800/50 transition border border-transparent hover:border-gray-200 dark:hover:border-gray-700">
          <ToggleSwitch
            size="sm"
            checked={productCheck === '1'}
            onChange={() => setProductCheck(productCheck === '1' ? '0' : '1')}
            disabled={disabled}
            ariaLabel="Print Item Name in Label"
            className="mt-0.5"
          />
          <div className="text-sm">
            <p className="font-semibold text-gray-700 dark:text-gray-200">Print Item Name in Label</p>
            <p className="text-xs text-gray-400 dark:text-gray-500">Include parsed details on shipment invoice</p>
          </div>
        </div>

        <div className="flex items-start gap-3 p-3 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-800/50 transition border border-transparent hover:border-gray-200 dark:hover:border-gray-700">
          <ToggleSwitch
            size="sm"
            checked={skuCheck === '1'}
            onChange={() => setSkuCheck(skuCheck === '1' ? '0' : '1')}
            disabled={disabled}
            ariaLabel="Print SKU Name in Label"
            className="mt-0.5"
          />
          <div className="text-sm">
            <p className="font-semibold text-gray-700 dark:text-gray-200">Print SKU Name in Label</p>
            <p className="text-xs text-gray-400 dark:text-gray-500">Append items' unique code to shipping labels</p>
          </div>
        </div>

        <div className="flex items-start gap-3 p-3 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-800/50 transition border border-transparent hover:border-gray-200 dark:hover:border-gray-700">
          <ToggleSwitch
            size="sm"
            checked={weightCheck === '1'}
            onChange={() => setWeightCheck(weightCheck === '1' ? '0' : '1')}
            disabled={disabled}
            ariaLabel="Auto Calculate Weight"
            className="mt-0.5"
          />
          <div className="text-sm">
            <p className="font-semibold text-gray-700 dark:text-gray-200">Auto Calculate Weight</p>
            <p className="text-xs text-gray-400 dark:text-gray-500">Use order item weight or fall back to default</p>
          </div>
        </div>

        <div className="flex items-start gap-3 p-3 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-800/50 transition border border-transparent hover:border-gray-200 dark:hover:border-gray-700">
          <ToggleSwitch
            size="sm"
            checked={piecesCheck === '1'}
            onChange={() => setPiecesCheck(piecesCheck === '1' ? '0' : '1')}
            disabled={disabled}
            ariaLabel="Auto Calculate Pieces"
            className="mt-0.5"
          />
          <div className="text-sm">
            <p className="font-semibold text-gray-700 dark:text-gray-200">Auto Calculate Pieces</p>
            <p className="text-xs text-gray-400 dark:text-gray-500">Extract quantity automatically or use defaults</p>
          </div>
        </div>

        <div className="flex items-start gap-3 p-3 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-800/50 transition border border-transparent hover:border-gray-200 dark:hover:border-gray-700">
          <ToggleSwitch
            size="sm"
            checked={codCheck === '1'}
            onChange={() => setCodCheck(codCheck === '1' ? '0' : '1')}
            disabled={disabled}
            ariaLabel="Calculate Non-COD (Prepaid) as Zero"
            className="mt-0.5"
          />
          <div className="text-sm">
            <p className="font-semibold text-gray-700 dark:text-gray-200">Calculate Non-COD (Prepaid) as Zero</p>
            <p className="text-xs text-gray-400 dark:text-gray-500">Set booking amount to 0 for prepaid/advance paid orders</p>
          </div>
        </div>

        <div className="flex items-start gap-3 p-3 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-800/50 transition border border-transparent hover:border-gray-200 dark:hover:border-gray-700">
          <ToggleSwitch
            size="sm"
            checked={notesCheck === '1'}
            onChange={() => setNotesCheck(notesCheck === '1' ? '0' : '1')}
            disabled={disabled}
            ariaLabel="Print Order Notes in Remarks"
            className="mt-0.5"
          />
          <div className="text-sm">
            <p className="font-semibold text-gray-700 dark:text-gray-200">Print Order Notes in Remarks</p>
            <p className="text-xs text-gray-400 dark:text-gray-500">Combine custom customer notes with default remarks</p>
          </div>
        </div>

        <div className="flex items-start gap-3 p-3 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-800/50 transition border border-transparent hover:border-gray-200 dark:hover:border-gray-700">
          <ToggleSwitch
            size="sm"
            checked={autoDownloadLabel}
            onChange={() => setAutoDownloadLabel(!autoDownloadLabel)}
            disabled={disabled}
            ariaLabel="Auto-Download Shipping Label PDF After Fulfillment"
            className="mt-0.5"
          />
          <div className="text-sm">
            <p className="font-semibold text-gray-700 dark:text-gray-200">Auto-Download Shipping Label PDF After Fulfillment</p>
            <p className="text-xs text-gray-400 dark:text-gray-500">When enabled, a browser download trigger launches for postex-labels.pdf on booking success</p>
          </div>
        </div>
      </div>
    </div>
  );
}
