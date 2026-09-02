'use client';

import React, { useState } from 'react';
import { DocumentItem } from '@/types';
import { documentStore } from '@/lib/services/documentStore';
import { authStore } from '@/lib/services/authStore';
import { X, EyeOff, ShieldCheck, CheckSquare, Square } from 'lucide-react';

export const RedactModal: React.FC<{ doc: DocumentItem; onClose: () => void; onRedactSuccess: (newDoc: DocumentItem) => void }> = ({
  doc,
  onClose,
  onRedactSuccess,
}) => {
  const [selectedFields, setSelectedFields] = useState<string[]>([
    'Phone Numbers',
    'Protected Witness Identity',
    'Vehicle Registrations',
  ]);
  const [processing, setProcessing] = useState(false);

  const availableFields = [
    'Phone Numbers',
    'Email Addresses',
    'Protected Witness Identity',
    'Vehicle Registrations',
    'Home Addresses',
    'Bank Account Numbers',
  ];

  const toggleField = (field: string) => {
    if (selectedFields.includes(field)) {
      setSelectedFields(selectedFields.filter(f => f !== field));
    } else {
      setSelectedFields([...selectedFields, field]);
    }
  };

  const handleCreateRedaction = async () => {
    setProcessing(true);
    const currentUser = authStore.getCurrentUser();
    const redactedDoc = await documentStore.createRedactedDerivative(doc.id, selectedFields, currentUser);
    setProcessing(false);
    onRedactSuccess(redactedDoc);
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-gov-900 border border-gov-700 rounded-lg max-w-lg w-full shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-4 bg-gov-950 border-b border-gov-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <EyeOff className="w-5 h-5 text-gold-400" />
            <h3 className="text-sm font-bold text-slate-100 font-mono">
              CREATE COURT-ORDERED REDACTED DERIVATIVE
            </h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-200">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-xs">
          <div className="bg-gov-850 p-3 rounded border border-gov-800 text-slate-300">
            <p className="font-semibold text-slate-200">Original Document Immutable Preservation Rule:</p>
            <p className="text-[11px] text-slate-400 mt-1">
              RAKSHAK never mutates or overwrites the original registered evidence object ({doc.id}). Redaction generates a separate, cryptographically linked <strong className="text-gold-400 font-mono">Redacted Derivative Version</strong>.
            </p>
          </div>

          <div>
            <label className="block text-[11px] font-mono text-slate-300 mb-2 font-bold uppercase">
              Select Sensitive Information Categories to Mask:
            </label>
            <div className="grid grid-cols-2 gap-2">
              {availableFields.map((field) => {
                const checked = selectedFields.includes(field);
                return (
                  <button
                    key={field}
                    onClick={() => toggleField(field)}
                    className={`p-2.5 rounded border text-left flex items-center gap-2 transition-colors ${
                      checked
                        ? 'bg-gov-850 border-gold-500 text-gold-400'
                        : 'bg-gov-950 border-gov-800 text-slate-400 hover:bg-gov-850'
                    }`}
                  >
                    {checked ? <CheckSquare className="w-4 h-4 text-gold-400 shrink-0" /> : <Square className="w-4 h-4 shrink-0" />}
                    <span className="font-medium text-[11px]">{field}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="bg-gov-950 p-3 rounded border border-gov-800 text-[11px] font-mono text-slate-300">
            <span className="text-gold-400 font-bold block mb-1">PREVIEW OF DERIVATIVE REDACTION LOGIC:</span>
            <p className="text-slate-400 italic">
              "Witness [REDACTED WITNESS] observed vehicle [REDACTED VEHICLE REGISTRATION] near scene. Contact phone number recorded as [REDACTED PHONE]."
            </p>
          </div>

          <button
            disabled={processing || selectedFields.length === 0}
            onClick={handleCreateRedaction}
            className="w-full py-2.5 bg-gold-500 hover:bg-gold-600 disabled:opacity-40 text-gov-950 font-bold text-xs rounded transition-colors flex items-center justify-center gap-2"
          >
            <ShieldCheck className="w-4 h-4" />
            {processing ? 'Generating Cryptographic Derivative...' : 'Generate Redacted Derivative File'}
          </button>
        </div>
      </div>
    </div>
  );
};
