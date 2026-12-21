/** Patterns in the shipped bundle that the community scanner rejects (`errors`) and ones that are left on purpose (`residual`, counts). */
export declare function scanBundle(text: string): { errors: string[]; residual: Record<string, number> };
