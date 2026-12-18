// Official AVĐR Đợt 4-2026 Exam Roster (119 students)
export const EXAM_ROSTER_NAMES = [
  "Võ Thiên An",
  "Trần Nguyễn Hoàng Ân",
  "Trần Hoàng Anh",
  "Đặng Nguyễn Nhật Anh",
  "Nguyễn Tâm Anh",
  "Nguyễn Ngọc Anh Bằng",
  "Tân Quốc Bảo",
  "Nguyễn Trịnh Gia Bảo",
  "Nguyễn Chí Bảo",
  "Trần Thanh Bình",
  "Hồ Minh Châu",
  "Cao Huân Chương",
  "Trương Hữu Của",
  "Lê Trần Hải Đăng",
  "Đinh Tiến Đạt",
  "Phạm Tấn Đạt",
  "Cao Trần Xuân Diệu",
  "Bùi Hữu Đức",
  "Nguyễn Thanh Hà",
  "Nguyễn Hoàng Hải",
  "Lữ Huỳ nh Hải",
  "Phạm Thị Mỹ Hạnh",
  "Quách Thanh Hiền",
  "Đặng Công Hiếu",
  "Nguyễn Hoàng Minh Hiếu",
  "Đào Văn Hoàng",
  "Lê Hải Hoàng",
  "Dương Đình Hoàng",
  "Nguyễn Huy Hoàng",
  "Nguyễn Gia Hưng",
  "Trần Tiến Hưng",
  "Võ Xuân Huy",
  "Huỳnh Trần Hữu Huy",
  "Đinh Quốc Huy",
  "Trương Minh Kha",
  "Trần Vĩ Khang",
  "Đặng Lê Quốc Khang",
  "Lê Duy Khánh",
  "Đinh Xuân Khiêm",
  "Đinh Khải Khoa",
  "Lâm Trường Đăng Khoa",
  "Châu Tuấn Kiệt",
  "Võ Kim Kiều",
  "Lê Phong Lan",
  "Nguyễn Thị Thúy Liên",
  "Lê Văn Linh",
  "Nguyễn Ngọc Yến Linh",
  "Nguyễn Thị Thúy Loan",
  "Cao Hoàng Long",
  "Hoàng Lê Bảo Long",
  "Võ Hoàng Long",
  "Vũ Minh Lực",
  "Nguyễn Quang Lượng",
  "Chung Hải Mi",
  "Bùi Tấn Minh",
  "Hoàng Hữu Nghĩa",
  "Hồ Như Ngọc",
  "Lê Thị Bảo Ngọc",
  "Huỳnh Quốc Nguyên",
  "Nguyễn Anh Nguyên",
  "Nguyễn Tấn Nhã",
  "Nguyễn Thành Nhân",
  "Nguyễn Huỳnh Trọng Nhân",
  "Mai Thống Nhất",
  "Trịnh Trần Đăng Nhật",
  "Lương Minh Nhật",
  "Trần Thị Xuân Nhi",
  "Trần Thị Tuyết Nhi",
  "Nguyễn Thị Yến Nhi",
  "Trần Thị Hồng Nhiên",
  "Châu Thị Huỳnh Như",
  "Nguyễn Đức Khánh Phong",
  "Trịnh Thanh Phong",
  "Ngô Nhân Phong",
  "Hoàng Hữu Phú",
  "Nguyễn Văn Phú",
  "Trương Chí Phúc",
  "Nguyễn Lê Hồng Phúc",
  "Nguyễn Trần Minh Quân",
  "Nguyễn Hồng Quân",
  "Nguyễn Đức Quy",
  "Lê Viết Sơn",
  "Lê Thành Tài",
  "Phan Nguyễn Nhật Tâm",
  "Trần Lê Thân",
  "Trần Duy Thành",
  "Nguyễn Đức Thi",
  "Đặng Trường Thịnh",
  "Trương Ngọc Thông",
  "Bùi Thị Anh Thư",
  "Lý Trần Ngọc Anh Thư",
  "Bùi Anh Thư",
  "Nguyễn Ngọc Anh Thư",
  "Châu Ngọc Minh Thư",
  "Nguyễn Minh Tiến",
  "Phạm Ngọc Tiến",
  "Võ Nguyễn Trọng Tính",
  "Văn Đức Toàn",
  "Vũ Trương Mai Trâm",
  "Phan Nguyễn Yến Trang",
  "Lê Minh Trí",
  "Lê Công Trung",
  "Khổng Cẩm Tú",
  "Lê Tú",
  "Tăng Thanh Tú",
  "Nguyễn Hoàng Thanh Tú",
  "Trần Văn Tứ",
  "Trần Văn Tuấn",
  "Trần Anh Tuấn",
  "Nguyễn Thị Tuyên",
  "Phan Thị Ánh Tuyền",
  "Nguyễn Ngọc Phương Uyên",
  "Tạ Ngọc Khánh Vân",
  "Tạ Bội Vân",
  "Nguyễn Ngọc Thanh Vi",
  "Lâm Chí Vĩ",
  "Trần Thiên Vũ",
  "Nguyễn Ngọc Ý",
  "Nguyễn Thị Kim Yến"
];

function stripVnAccents(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

function hasVnAccent(str) {
  return /[ÀÁÂÃÈÉÊÌÍÒÓÔÕÙÚÝàáâãèéêìíòóôõùúýĂăĐđĨĩŨũƠơƯưẠ-ỹ]/.test(str);
}

const VN_NAME_REGEX = /^[\sA-Za-zÀÁÂÃÈÉÊÌÍÒÓÔÕÙÚÝàáâãèéêìíòóôõùúýĂăĐđĨĩŨũƠơƯưẠ-ỹ]+$/;

const INDEX = EXAM_ROSTER_NAMES.map((full) => {
  const words = full.split(' ');
  const lower = full.toLowerCase();
  const ascii = stripVnAccents(full);
  const suffixesLower = [];
  const suffixesAscii = [];
  for (let start = 0; start <= words.length - 2; start++) {
    const sub = words.slice(start).join(' ');
    suffixesLower.push(sub.toLowerCase());
    suffixesAscii.push(stripVnAccents(sub));
  }
  return { full, lower, ascii, suffixesLower, suffixesAscii };
});

export function validateRosterName(raw) {
  const normalized = String(raw || '').trim().replace(/\s+/g, ' ');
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
      error: 'Nhập ít nhất chữ lót + tên đúng trong danh sách thi nha (ví dụ: Minh Thư, Minh Trí)!',
    };
  }

  const inputLower = normalized.toLowerCase();
  const inputAscii = stripVnAccents(normalized);
  const userUsedAccents = hasVnAccent(normalized);

  // 1. Exact full-name match
  let matches = INDEX.filter((it) => (userUsedAccents ? it.lower === inputLower : it.ascii === inputAscii));

  // 2. Suffix match (chữ lót + tên, >= 2 từ)
  if (matches.length === 0) {
    matches = INDEX.filter((it) =>
      userUsedAccents ? it.suffixesLower.includes(inputLower) : it.suffixesAscii.includes(inputAscii)
    );
  }

  // 3. Partial-accent fallback (e.g. 'Gia bảo' or 'Minh Tri')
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
