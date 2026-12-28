# 用户登录

项目现在提供邮箱验证码登录，登录状态使用 HttpOnly 会话 Cookie 保存，客户和厂家共用同一套会话。首次验证 `ASSAMICA_ADMIN_EMAIL` 后会自动获得 `admin` 角色，后台 API 同时兼容原有 `ASSAMICA_ADMIN_KEY`。

## 邮箱登录

生产环境必须配置 `SMTP_HOST`、`SMTP_PORT`、`SMTP_USER`、`SMTP_PASS` 和 `MAIL_FROM`。本地开发未配置 SMTP 时，`POST /api/auth/request-code` 会返回 `devCode`，登录页也会显示它，便于联调。

## 微信扫码登录

在微信开放平台创建网站应用后配置 `WECHAT_APP_ID`、`WECHAT_APP_SECRET` 和 `WECHAT_REDIRECT_URI`。回调地址应填写部署后的 `/api/auth/wechat/callback`。配置完成后，`/login` 页面上的微信按钮会跳转到微信扫码授权，回调成功后写入同一套会话 Cookie。

微信登录没有邮箱时仍可以使用客户账号。绑定邮箱或账号合并需要后续增加账户设置页面，当前实现不会猜测或自动合并两个身份。

登录后创建的订单会绑定账号，并出现在“账号中的订单”。未登录订单仍可用订单号和查询码访问，登录后输入一次旧订单的查询码会自动尝试绑定。登录后保存的方案写入账号，换设备登录后可以继续使用。
