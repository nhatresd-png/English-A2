export interface NameValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

export function validateVietnameseName(raw: string): NameValidationResult {
  const normalized = String(raw || '')
    .normalize('NFC')
    .trim()
    .replace(/\s+/g, ' ');

  if (!normalized) {
    return {
      valid: false,
      normalized,
      error: 'Vui lòng nhập tên của bạn nhé!',
    };
  }

  if (normalized.length > 50) {
    return {
      valid: false,
      normalized: normalized.slice(0, 50),
      error: 'Tên tối đa 50 ký tự nhé!',
    };
  }

  return {
    valid: true,
    normalized,
  };
}
