export function translatePlanFeature(
  feature: string,
  t: (key: string) => string
): string {
  const featureMap: Record<string, string> = {
    "2.0% + 0.25€ fijo por transacción": t("planSelection.features.transactionFee"),
    "Productos ilimitados": t("planSelection.features.unlimitedProducts"),
    "Analytics avanzados": t("planSelection.features.advancedAnalytics"),
    "Reportes personalizados": t("planSelection.features.customReports"),
    "Gestión de mesas": t("planSelection.features.tableManagement"),
    "Gestión de personal": t("planSelection.features.staffManagement"),
    "Integraciones ilimitadas": t("planSelection.features.unlimitedIntegrations"),
    "Soporte prioritario 24/7": t("planSelection.features.prioritySupport"),
    "2.6% + 0.30€ fijo por transacción": t("planSelection.features.transactionFeeBasic"),
    "Menú digital ilimitado": t("planSelection.features.unlimitedDigitalMenu"),
    "Hasta 50 productos por menú": t("planSelection.features.upTo50Products"),
    "Códigos QR personalizados": t("planSelection.features.customQRCodes"),
    "Gestión de pedidos básica": t("planSelection.features.basicOrderManagement"),
    "Panel de control básico": t("planSelection.features.basicDashboard"),
    "Soporte por email": t("planSelection.features.emailSupport"),
    "2.0% + €0.25 fixed per transaction": t("planSelection.features.transactionFee"),
    "Unlimited products": t("planSelection.features.unlimitedProducts"),
    "Advanced analytics": t("planSelection.features.advancedAnalytics"),
    "Custom reports": t("planSelection.features.customReports"),
    "Table management": t("planSelection.features.tableManagement"),
    "Staff management": t("planSelection.features.staffManagement"),
    "Unlimited integrations": t("planSelection.features.unlimitedIntegrations"),
    "24/7 priority support": t("planSelection.features.prioritySupport"),
    "2.6% + €0.30 fixed per transaction": t("planSelection.features.transactionFeeBasic"),
    "Unlimited digital menu": t("planSelection.features.unlimitedDigitalMenu"),
    "Up to 50 products per menu": t("planSelection.features.upTo50Products"),
    "Custom QR codes": t("planSelection.features.customQRCodes"),
    "Basic order management": t("planSelection.features.basicOrderManagement"),
    "Basic dashboard": t("planSelection.features.basicDashboard"),
    "Email support": t("planSelection.features.emailSupport"),
  }
  return featureMap[feature] || feature
}
