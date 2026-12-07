const DEFAULT_PE_EXTERNAL_URL =
  'https://open.weixin.qq.com/connect/oauth2/authorize?appid=wxa2d196aa4b8a7600&redirect_uri=http%3A%2F%2F5itsn.com%2FWeixin%2FOAuth2%2FUserInfoCallback&response_type=code&scope=snsapi_userinfo&state=TestUrlTestResult&connect_redirect=1#wechat_redirect'

function resolvePeExternalUrl() {
  if (typeof process !== 'undefined' && process.env && process.env.VITE_PE_EXTERNAL_URL) {
    const configured = String(process.env.VITE_PE_EXTERNAL_URL).trim()
    if (configured) {
      return configured
    }
  }
  return DEFAULT_PE_EXTERNAL_URL
}

const ENV_CONFIG = {
  dev: {
    resourceDomain: 'http://localhost:8080/',
    requestTimeout: 15000
  },
  staging: {
    resourceDomain: 'https://gdeiassistant.azurewebsites.net/',
    requestTimeout: 15000
  },
  prod: {
    resourceDomain: 'https://gdeiassistant.azurewebsites.net/',
    requestTimeout: 15000
  }
}

function normalizeDomain(domain) {
  if (!domain || typeof domain !== 'string') {
    return ''
  }
  return domain.endsWith('/') ? domain : `${domain}/`
}

function resolveMiniProgramEnvVersion() {
  try {
    if (typeof wx !== 'undefined' && wx.getAccountInfoSync) {
      const accountInfo = wx.getAccountInfoSync()
      return accountInfo && accountInfo.miniProgram ? accountInfo.miniProgram.envVersion || '' : ''
    }
  } catch (error) {
    // Ignore runtime detection failure and fallback below.
  }
  return ''
}

function resolveCurrentEnv(envVersion) {
  try {
    if (envVersion) {
      // WeChat runtime mapping:
      // develop -> local development
      // trial -> staging
      // release -> production
      if (envVersion === 'develop') {
        return 'dev'
      }
      if (envVersion === 'trial') {
        return 'staging'
      }
      if (envVersion === 'release') {
        return 'prod'
      }
    }
  } catch (error) {
    // Ignore runtime detection failure and fallback below.
  }

  if (typeof process !== 'undefined' && process.env && process.env.NODE_ENV) {
    if (process.env.NODE_ENV === 'development') {
      return 'dev'
    }
    if (process.env.NODE_ENV === 'staging') {
      return 'staging'
    }
    return 'prod'
  }

  return 'prod'
}

function resolveAllowRuntimeDebugOptions(currentEnv, envVersion) {
  if (typeof wx !== 'undefined') {
    return envVersion !== 'release'
  }

  if (typeof process !== 'undefined' && process.env && process.env.NODE_ENV) {
    return process.env.NODE_ENV !== 'production'
  }

  return currentEnv !== 'prod'
}

function isDevtoolsRuntime() {
  try {
    if (typeof wx !== 'undefined') {
      if (wx.getDeviceInfo) {
        const deviceInfo = wx.getDeviceInfo()
        return deviceInfo && deviceInfo.platform === 'devtools'
      }

      if (wx.getSystemInfoSync) {
        const systemInfo = wx.getSystemInfoSync()
        return systemInfo && systemInfo.platform === 'devtools'
      }
    }
  } catch (error) {
    // Ignore runtime platform detection failures.
  }
  return false
}

function resolveResourceDomain(currentEnv) {
  if (currentEnv === 'dev') {
    if (isDevtoolsRuntime()) {
      return normalizeDomain(ENV_CONFIG.dev.resourceDomain)
    }
    // Real-device develop builds usually cannot access localhost.
    return normalizeDomain(ENV_CONFIG.staging.resourceDomain)
  }

  if (currentEnv === 'staging') {
    return normalizeDomain(ENV_CONFIG.staging.resourceDomain)
  }

  return normalizeDomain(ENV_CONFIG.prod.resourceDomain)
}

const miniProgramEnvVersion = resolveMiniProgramEnvVersion()
const currentEnv = resolveCurrentEnv(miniProgramEnvVersion)
const envConfig = ENV_CONFIG[currentEnv] || ENV_CONFIG.prod
const PE_EXTERNAL_URL = resolvePeExternalUrl()

module.exports = {
  currentEnv,
  allowRuntimeDebugOptions: resolveAllowRuntimeDebugOptions(currentEnv, miniProgramEnvVersion),
  ...envConfig,
  resourceDomain: resolveResourceDomain(currentEnv),
  DEFAULT_PE_EXTERNAL_URL,
  PE_EXTERNAL_URL,
  peExternalUrl: PE_EXTERNAL_URL
}
