// Payload QRIS dinamis (EMVCo MPM) untuk UJI COBA. Merchant (NMID) masih fiktif, jadi QR ini
// terbaca sebagai QRIS bernominal tetapi tidak bisa dibayar sungguhan.
import QRCode from "qrcode";

const tlv = (id: string, value: string) => `${id}${String(value.length).padStart(2, "0")}${value}`;

/** CRC16-CCITT (poly 0x1021, awal 0xFFFF), sesuai spesifikasi QRIS. */
function crc16(text: string): string {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i++) {
    crc ^= text.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export function qrisPayload(order: { id: string; amount: number }): string {
  const ref = order.id.replace(/-/g, "").slice(0, 20).toUpperCase();
  const body =
    tlv("00", "01") +
    tlv("01", "12") + // 12 = dinamis (sekali pakai, bernominal)
    tlv("26", tlv("00", "ID.CO.AYOASN.WWW") + tlv("01", "9360000000000000000") + tlv("03", "UMI")) +
    tlv("51", tlv("00", "ID.CO.QRIS.WWW") + tlv("02", "ID0000000000000") + tlv("03", "UMI")) +
    tlv("52", "8299") + // MCC: layanan pendidikan
    tlv("53", "360") + // IDR
    tlv("54", String(order.amount)) +
    tlv("58", "ID") +
    tlv("59", "AYOASN UJICOBA") +
    tlv("60", "JAKARTA") +
    tlv("62", tlv("01", ref)) +
    "6304";
  return body + crc16(body);
}

export function qrisSvg(order: { id: string; amount: number }): Promise<string> {
  return QRCode.toString(qrisPayload(order), { type: "svg", margin: 1, errorCorrectionLevel: "M" });
}
