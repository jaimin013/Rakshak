import { 
  EntityNode, 
  EntityRelationship, 
  ContradictionItem, 
  AITimelineEvent 
} from '@/types';
import { 
  SEED_AI_ENTITIES, 
  SEED_AI_RELATIONSHIPS, 
  SEED_CONTRADICTIONS, 
  SEED_AI_TIMELINE,
  SEED_DOCUMENTS
} from '../seedData';

export interface AIChatMessage {
  id: string;
  sender: 'USER' | 'CASELENS_AI';
  text: string;
  timestamp: string;
  citations?: {
    documentId: string;
    documentTitle: string;
    page: number;
    snippet: string;
  }[];
  confidenceScore?: number;
}

export class AIService {
  private static instance: AIService;

  public static getInstance(): AIService {
    if (!AIService.instance) {
      AIService.instance = new AIService();
    }
    return AIService.instance;
  }

  public queryCaseLens(prompt: string, caseId: string): AIChatMessage {
    const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const lowerPrompt = prompt.toLowerCase();

    // 1. Case Summary Question
    if (lowerPrompt.includes('summary') || lowerPrompt.includes('summarize') || lowerPrompt.includes('overview')) {
      return {
        id: `MSG-${Date.now()}`,
        sender: 'CASELENS_AI',
        timestamp,
        text: `**Operation Safeguard Case Summary:**\n\nInvestigation CR-2026-005821 concerns an interstate organized vehicle theft syndicate operating across Gujarat, Maharashtra, and Rajasthan.\n\n* **Primary Incident:** Theft of a white Hyundai Creta (GJ-01-KC-9012) on 12/08/2026 at 22:10 hrs outside Bodakdev Commercial Plaza.\n* **Modus Operandi:** Suspect Vikram alias 'Vicky' utilized an Autel MaxiIM key programmer tool to clone vehicle EEPROM key frequencies via the OBD port in approximately 15 seconds without breaking glass.\n* **Seizure & Recovery:** On 21/08/2026, Crime Branch Unit 4 executed a court search warrant on a Sanand warehouse, recovering the stolen Creta, key cloning scanners, 4 blank smart key fobs, and forged RTO registration documents.\n* **Hardware Analysis:** FSL examination revealed 14 previous key cloning logs in the scanner EEPROM and Telegram communications coordinating cross-state resale with buyer 'ChopShop_Raj'.`,
        citations: [
          {
            documentId: 'DOC-RAK-82931',
            documentTitle: 'First Information Report (FIR 0582/2026)',
            page: 1,
            snippet: 'Details of theft of Hyundai Creta GJ-01-KC-9012 near Bodakdev plaza.',
          },
          {
            documentId: 'DOC-RAK-82935',
            documentTitle: 'Seizure Memo — Sanand Warehouse',
            page: 1,
            snippet: 'Recovery of stolen Creta, Autel key scanner, and forged RC books.',
          },
          {
            documentId: 'DOC-RAK-82936',
            documentTitle: 'Gujarat FSL Digital Forensic Report',
            page: 2,
            snippet: 'EEPROM extraction revealing 14 cloning logs and Telegram chats with ChopShop_Raj.',
          }
        ],
        confidenceScore: 0.96,
      };
    }

    // 2. Suspect & Vehicle Link Question
    if (lowerPrompt.includes('vehicle') || lowerPrompt.includes('suspect') || lowerPrompt.includes('link') || lowerPrompt.includes('creta')) {
      return {
        id: `MSG-${Date.now()}`,
        sender: 'CASELENS_AI',
        timestamp,
        text: `**Evidence linking Suspect Vikram alias Vicky to Vehicle GJ-01-KC-9012:**\n\n1. **CCTV Telemetry Identification:** SG Highway Toll Camera 4B captured stolen Creta passing at 22:17:40 hrs. ALPR matched license plate with 98.4% confidence and facial analysis matched suspect Vikram.\n2. **Hardware EEPROM Extraction:** Key transponder ID extracted from the seized Autel scanner matches the stolen Hyundai Creta's ECM engine control unit.\n3. **Telegram Chat Trace:** Phone extraction from suspect's Samsung Galaxy S22 contains encrypted chat logs coordinating the delivery of vehicle GJ-01-KC-9012 to Sanand warehouse.`,
        citations: [
          {
            documentId: 'DOC-RAK-82934',
            documentTitle: 'CCTV Forensic Analysis Report (Cam 4B)',
            page: 2,
            snippet: 'Optical enhancement of driver cabin matching suspect Vikram alias Vicky.',
          },
          {
            documentId: 'DOC-RAK-82936',
            documentTitle: 'Gujarat FSL Digital Forensic Report',
            page: 3,
            snippet: 'EEPROM transponder ID match between scanner and stolen Creta ECM.',
          }
        ],
        confidenceScore: 0.98,
      };
    }

    // 3. Contradictions Question
    if (lowerPrompt.includes('contradiction') || lowerPrompt.includes('inconsistency') || lowerPrompt.includes('witness')) {
      return {
        id: `MSG-${Date.now()}`,
        sender: 'CASELENS_AI',
        timestamp,
        text: `**Identified Witness Statement Discrepancy:**\n\n* **Witness Ramesh Kumar (Auto Driver):** States he observed a **white hatchback/SUV** unlocked at 22:10 hrs and driven off towards SG Highway.\n* **Witness Mohan Lal (Security Guard):** States he observed a **dark-black sedan** leaving the driveway at 22:15 hrs driven by a person in a red shirt.\n\n* **CaseLens Synthesis:** CCTV Toll feed analysis confirms two vehicles departed sequentially: first the stolen white Creta at 22:10 hrs, followed by a dark sedan escort vehicle at 22:15 hrs. Mohan Lal likely only observed the escort vehicle.`,
        citations: [
          {
            documentId: 'DOC-RAK-82932',
            documentTitle: 'Witness Statement — Ramesh Kumar',
            page: 1,
            snippet: 'Witness observed white hatchback unlocked without breaking glass at 22:10 hrs.',
          },
          {
            documentId: 'DOC-RAK-82933',
            documentTitle: 'Witness Statement — Mohan Lal',
            page: 1,
            snippet: 'Witness observed dark-black sedan leaving complex at 22:15 hrs.',
          }
        ],
        confidenceScore: 0.89,
      };
    }

    // Default Fallback Case Query
    return {
      id: `MSG-${Date.now()}`,
      sender: 'CASELENS_AI',
      timestamp,
      text: `Based on authorized documents in case **CR-2026-005821**:\n\nThe case file contains 8 registered evidence objects including the primary FIR, witness statements, CCTV forensic reports, seizure memo, and FSL hardware extraction logs. All 8 documents have verified SHA-256 fingerprints anchored on the RAKSHAK permissioned ledger.\n\nYou may ask specific questions regarding timeline events, hardware key cloning details, suspect links, or request witness statement cross-referencing.`,
      citations: [
        {
          documentId: 'DOC-RAK-82931',
          documentTitle: 'FIR No. 0582/2026',
          page: 1,
          snippet: 'Registered Crime Branch Case File.',
        }
      ],
      confidenceScore: 0.94,
    };
  }

  public getEntities(): EntityNode[] {
    return SEED_AI_ENTITIES;
  }

  public getRelationships(): EntityRelationship[] {
    return SEED_AI_RELATIONSHIPS;
  }

  public getContradictions(): ContradictionItem[] {
    return SEED_CONTRADICTIONS;
  }

  public getTimeline(): AITimelineEvent[] {
    return SEED_AI_TIMELINE;
  }
}

export const aiService = AIService.getInstance();
