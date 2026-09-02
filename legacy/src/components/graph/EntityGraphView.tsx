'use client';

import React, { useState } from 'react';
import { EntityNode, EntityRelationship } from '@/types';
import { SEED_AI_ENTITIES, SEED_AI_RELATIONSHIPS } from '@/lib/seedData';
import { Network, User, Car, Smartphone, MapPin, Building2, Shield, FileText, Info, ChevronRight } from 'lucide-react';

export const EntityGraphView: React.FC<{ caseId: string }> = ({ caseId }) => {
  const entities = SEED_AI_ENTITIES;
  const relationships = SEED_AI_RELATIONSHIPS;
  const [selectedEntity, setSelectedEntity] = useState<EntityNode>(entities[0]);

  const getEntityIcon = (type: EntityNode['type']) => {
    switch (type) {
      case 'PERSON': return User;
      case 'VEHICLE': return Car;
      case 'PHONE': return Smartphone;
      case 'LOCATION': return MapPin;
      case 'ORGANIZATION': return Building2;
      case 'EVIDENCE': return Shield;
      default: return FileText;
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Graph Visualizer Topology Area */}
      <div className="lg:col-span-2 bg-gov-900 border border-gov-800 rounded-lg p-5 shadow-2xl relative min-h-[500px] flex flex-col justify-between overflow-hidden">
        <div className="flex items-center justify-between border-b border-gov-800 pb-3 z-10">
          <div className="flex items-center gap-2">
            <Network className="w-5 h-5 text-gold-400" />
            <h3 className="text-xs font-bold text-slate-100 font-mono">
              INVESTIGATION ENTITY TOPOLOGY & RELATIONSHIPS
            </h3>
          </div>
          <span className="text-[10px] bg-gov-950 px-2 py-1 rounded text-slate-400 font-mono border border-gov-800">
            Interactive Node Map ({entities.length} Nodes, {relationships.length} Links)
          </span>
        </div>

        {/* SVG Topology Nodes & Edge Rendering */}
        <div className="relative my-6 h-96 bg-gov-950 rounded-lg border border-gov-850 p-4 flex items-center justify-center">
          <svg className="absolute inset-0 w-full h-full pointer-events-none">
            {/* Draw Links */}
            <line x1="20%" y1="30%" x2="50%" y2="30%" stroke="#4A6999" strokeWidth="2" strokeDasharray="4" />
            <line x1="50%" y1="30%" x2="80%" y2="30%" stroke="#D4AF37" strokeWidth="2" />
            <line x1="50%" y1="30%" x2="50%" y2="70%" stroke="#4A6999" strokeWidth="2" />
            <line x1="20%" y1="70%" x2="50%" y2="70%" stroke="#4A6999" strokeWidth="2" strokeDasharray="4" />
            <line x1="80%" y1="30%" x2="80%" y2="70%" stroke="#D4AF37" strokeWidth="2" />
          </svg>

          {/* Interactive Node Cards */}
          <div className="grid grid-cols-3 gap-8 z-10 w-full max-w-2xl text-center">
            {entities.map((node) => {
              const Icon = getEntityIcon(node.type);
              const isSelected = selectedEntity.id === node.id;
              return (
                <button
                  key={node.id}
                  onClick={() => setSelectedEntity(node)}
                  className={`p-3 rounded-lg border flex flex-col items-center gap-1.5 transition-all ${
                    isSelected
                      ? 'bg-gov-800 border-gold-500 shadow-gov-glow scale-105'
                      : 'bg-gov-900 border-gov-750 hover:bg-gov-850 text-slate-300'
                  }`}
                >
                  <div className={`w-9 h-9 rounded-full flex items-center justify-center ${
                    isSelected ? 'bg-gold-500 text-gov-950' : 'bg-gov-950 text-gold-400 border border-gov-700'
                  }`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] font-bold text-slate-100 truncate w-full">{node.name}</span>
                  <span className="text-[9px] font-mono px-1.5 py-0.5 bg-gov-950 text-slate-400 rounded">
                    {node.type}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="text-[10px] font-mono text-slate-400 flex items-center justify-between border-t border-gov-800 pt-3">
          <span>Click any node to inspect detailed relationship links & source evidence documents.</span>
          <span className="text-gold-400 font-bold">Confidence Threshold: 75%+</span>
        </div>
      </div>

      {/* Node Inspector Detail Panel */}
      <div className="bg-gov-900 border border-gov-800 rounded-lg p-5 shadow-2xl flex flex-col justify-between">
        <div className="space-y-4">
          <div className="border-b border-gov-800 pb-3 flex items-center gap-2">
            <Info className="w-5 h-5 text-gold-400" />
            <h3 className="text-xs font-bold text-slate-100 font-mono uppercase">
              Entity Inspector Panel
            </h3>
          </div>

          {selectedEntity && (
            <div className="space-y-4">
              <div className="bg-gov-950 p-4 rounded border border-gov-800 space-y-2">
                <span className="text-[10px] font-mono text-gold-400 font-bold uppercase">{selectedEntity.type}</span>
                <h4 className="text-sm font-bold text-slate-100">{selectedEntity.name}</h4>
                <p className="text-xs text-slate-300">{selectedEntity.roleOrDetails}</p>
              </div>

              {/* Linked Relationships */}
              <div>
                <h5 className="text-[11px] font-mono font-bold text-slate-300 mb-2 uppercase">
                  Connected Relationships:
                </h5>
                <div className="space-y-2">
                  {relationships
                    .filter(r => r.sourceId === selectedEntity.id || r.targetId === selectedEntity.id)
                    .map(rel => {
                      const otherId = rel.sourceId === selectedEntity.id ? rel.targetId : rel.sourceId;
                      const otherNode = entities.find(e => e.id === otherId);
                      return (
                        <div key={rel.id} className="p-2.5 bg-gov-950 rounded border border-gov-850 text-xs space-y-1">
                          <div className="flex items-center justify-between font-mono">
                            <span className="text-gold-400 font-bold">{rel.relation}</span>
                            <span className="text-[10px] text-emerald-400 bg-emerald-950 px-1 rounded">
                              {(rel.confidence * 100).toFixed(0)}% Confidence
                            </span>
                          </div>
                          <p className="text-slate-200 font-medium">{otherNode?.name}</p>
                          <p className="text-[10px] text-slate-400 font-mono">Source Doc: {rel.sourceDocumentId}</p>
                        </div>
                      );
                    })}
                </div>
              </div>

              {/* Mentioned In Evidence Documents */}
              <div>
                <h5 className="text-[11px] font-mono font-bold text-slate-300 mb-2 uppercase">
                  Mentioned In Documents ({selectedEntity.documentIds.length}):
                </h5>
                <div className="space-y-1">
                  {selectedEntity.documentIds.map(docId => (
                    <div key={docId} className="flex items-center justify-between p-2 bg-gov-950 rounded text-xs font-mono text-slate-300">
                      <span>{docId}</span>
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
