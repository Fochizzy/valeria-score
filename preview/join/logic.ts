// The QR code for the join preview, made by the library the app's own uses.
import QRCode from 'qrcode/lib/core/qrcode'
import SvgRenderer from 'qrcode/lib/renderer/svg-tag'

export function qrSvg(text: string): string {
  return SvgRenderer.render(QRCode.create(text, { errorCorrectionLevel: 'M' }), { margin: 0 })
}
