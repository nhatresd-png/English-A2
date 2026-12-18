import { EXAM_ROSTER_NAMES } from '../data/examRoster';

function stripVnAccents(str: string): string {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

function hasVnAccent(str: string): boolean {
  return /[ÀÁÂÃÈÉÊÌÍÒÓÔÕÙÚÝàáâãèéêìíòóôõùúýĂăĐđĨĩŨũƠơƯưẠ-ỹ]/.test(str);
}

const VN_NAME_REGEX = /^[\sA-Za-zÀÁÂÃÈÉÊÌÍÒÓÔÕÙÚÝàáâãèéêìíòóôõùúýĂăĐđĨĩŨũƠơƯưẠ-ỹ]+$/;

const INDEX = EXAM_ROSTER_NAMES.map((full) => {
  const words = full.split(' ');
  const lower = full.toLowerCase();
  const ascii = stripVnAccents(full);
  const suffixesLower: string[] = [];
  const suffixesAscii: string[] = [];
  for (let start = 0; start <= words.length - 2; start++) {
    const sub = words.slice(start).join(' ');
    suffixesLower.push(sub.toLowerCase());
    suffixesAscii.push(stripVnAccents(sub));
  }
  return { full, lower, ascii, suffixesLower, suffixesAscii };
});

export interface NameValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

export function validateVietnameseName(raw: string): NameValidationResult {
  const normalized = String(raw || '')
    .trim()
    .replace(/\s+/g, ' ');

  if (!normalized || !VN_NAME_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Bạn có trong danh sách thi đâu mà vô chơi :))) Khai thật đê!',
    };
  }

  const words = normalized.split(' ');
  if (words.length < 2) {
    return {
      valid: false,
      normalized,
      error: 'Nhập ít nhất chữ lót + tên nha (ví dụ: Minh Thư, Minh Trí)!',
    };
  }

  const inputLower = normalized.toLowerCase();
  const inputAscii = stripVnAccents(normalized);
  const userUsedAccents = hasVnAccent(normalized);

  let matches = INDEX.filter((it) => (userUsedAccents ? it.lower === inputLower : it.ascii === inputAscii));

  if (matches.length === 0) {
    matches = INDEX.filter((it) =>
      userUsedAccents ? it.suffixesLower.includes(inputLower) : it.suffixesAscii.includes(inputAscii)
    );
  }

  if (matches.length === 0 && userUsedAccents) {
    matches = INDEX.filter((it) => it.ascii === inputAscii || it.suffixesAscii.includes(inputAscii));
  }

  if (matches.length === 0) {
    return {
      valid: false,
      normalized,
      error: 'Bạn có trong danh sách thi đâu mà vô chơi :))) Khai thật đê!',
    };
  }

  if (matches.length > 1) {
    return {
      valid: false,
      normalized,
      error: `Có ${matches.length} bạn tên "${normalized}" trong danh sách thi — nhập đầy đủ Họ và Tên để phân biệt nha!`,
    };
  }

  return {
    valid: true,
    normalized: matches[0].full,
  };
}
