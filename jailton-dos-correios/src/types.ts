
export interface TrackingEvent {
  status: string;
  location: string;
  timestamp: string;
}

export interface Package {
  id: string;
  trackingCode: string;
  description: string;
  status: string;
  location: string;
  lastUpdate: string; // ISO String
  recipientPhone: string;
  userId: string;
  createdAt: any;
  updatedAt: any;
  history: TrackingEvent[];
}

export type OperationType = 'create' | 'update' | 'delete' | 'list' | 'get' | 'write';

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  }
}
