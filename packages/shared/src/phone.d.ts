export declare const INDIAN_MOBILE_10_REGEX: RegExp;
export declare const INDIAN_E164_REGEX: RegExp;

export declare function tryNormalizeIndianPhone(raw?: string | null): string | null;
export declare function normalizeIndianPhone(raw: string): string;
export declare function toIndian10Digits(raw?: string | null): string;
export declare function sanitizeIndianPhoneInput(raw: string): string;
export declare function maskIndianPhone(raw?: string | null, style?: 'log' | 'display'): string;
export declare function formatIndianPhoneDisplay(raw?: string | null): string;
