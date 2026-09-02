'use client';

import React, { useState, useEffect } from 'react';
import { authStore } from '@/lib/services/authStore';
import { SEED_USERS } from '@/lib/seedData';
import { User } from '@/types';
import { UserCheck, Shield, ChevronDown, Check } from 'lucide-react';

export const RoleSwitcher: React.FC = () => {
  const [currentUser, setCurrentUser] = useState<User>(authStore.getCurrentUser());
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const unsubscribe = authStore.subscribe(() => {
      setCurrentUser(authStore.getCurrentUser());
    });
    return unsubscribe;
  }, []);

  const handleSelectUser = (user: User) => {
    authStore.setCurrentUser(user);
    setIsOpen(false);
  };

  return (
    <div className="relative">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-3 py-1.5 bg-gov-850 hover:bg-gov-800 border border-gov-700 rounded-md text-xs font-medium text-slate-200 transition-colors"
      >
        <Shield className="w-3.5 h-3.5 text-gold-400" />
        <div className="flex flex-col text-left">
          <span className="font-semibold text-slate-100">{currentUser.name}</span>
          <span className="text-[10px] text-slate-400 font-mono">{currentUser.roleTitle} ({currentUser.id})</span>
        </div>
        <ChevronDown className="w-3.5 h-3.5 text-slate-400 ml-1" />
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 bg-gov-900 border border-gov-700 rounded-lg shadow-2xl z-50 overflow-hidden">
          <div className="p-2.5 bg-gov-950 border-b border-gov-800 flex items-center justify-between">
            <span className="text-xs font-semibold text-gold-400 flex items-center gap-1.5">
              <UserCheck className="w-4 h-4" />
              Role Permission Simulator
            </span>
            <span className="text-[10px] bg-gov-800 text-slate-400 px-2 py-0.5 rounded font-mono">
              RBAC Live Test
            </span>
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-gov-800/60">
            {SEED_USERS.map((user) => {
              const isSelected = user.id === currentUser.id;
              return (
                <button
                  key={user.id}
                  onClick={() => handleSelectUser(user)}
                  className={`w-full text-left p-3 flex items-start justify-between hover:bg-gov-850 transition-colors ${
                    isSelected ? 'bg-gov-850/90 border-l-4 border-gold-500' : ''
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-100">{user.name}</span>
                      <span className="text-[10px] font-mono px-1.5 py-0.2 bg-gov-800 text-slate-300 rounded">
                        {user.id}
                      </span>
                    </div>
                    <p className="text-[11px] font-medium text-slate-300">{user.roleTitle}</p>
                    <p className="text-[10px] text-slate-400">{user.department}</p>
                  </div>
                  {isSelected && <Check className="w-4 h-4 text-gold-400 shrink-0 mt-0.5" />}
                </button>
              );
            })}
          </div>
          
          <div className="p-2 bg-gov-950/80 border-t border-gov-800 text-[10px] text-slate-400 text-center">
            Switching identity dynamically updates authorization clearance across all modules.
          </div>
        </div>
      )}
    </div>
  );
};
