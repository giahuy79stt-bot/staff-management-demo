/** "iPhone, Safari" – đủ để đối chiếu, không lưu nguyên chuỗi nhận dạng. */
export function deviceName(userAgent: string) {
  const device = /iPhone/.test(userAgent) ? "iPhone" : /iPad/.test(userAgent) ? "iPad" : /Android/.test(userAgent) ? "Điện thoại Android" : /Windows/.test(userAgent) ? "Máy tính Windows" : /Mac/.test(userAgent) ? "Máy Mac" : "Thiết bị khác";
  const browser = /Zalo/i.test(userAgent) ? "Zalo" : /Edg/.test(userAgent) ? "Edge" : /SamsungBrowser/.test(userAgent) ? "Samsung" : /Chrome|CriOS/.test(userAgent) ? "Chrome" : /Firefox|FxiOS/.test(userAgent) ? "Firefox" : /Safari/.test(userAgent) ? "Safari" : "";
  return browser ? `${device}, ${browser}` : device;
}
