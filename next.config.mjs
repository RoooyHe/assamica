export default {
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || '',
  assetPrefix: process.env.NEXT_PUBLIC_BASE_PATH || '',
  devIndicators: false,
  serverExternalPackages: ['nodemailer', '@napi-rs/canvas'],
}
