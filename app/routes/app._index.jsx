import { useState, useEffect } from "react";
import {
  useLoaderData,
  useActionData,
  useSubmit,
  useNavigation,
} from "react-router";
import {
  Page,
  Layout,
  Card,
  BlockStack,
  InlineStack,
  Text,
  TextField,
  Select,
  Checkbox,
  Button,
  Banner,
  Box,
  Divider,
  Badge,
} from "@shopify/polaris";
import { authenticate } from "../shopify.server";

const DEFAULT_SETTINGS = {
  active: true,
  message: "Welcome to our store! Discover our latest collection.",
  ctaText: "Explore",
  linkType: "custom",
  selectedProductHandle: "",
  linkUrl: "/collections/all",
  openInNewTab: false,
  dismissible: true,
  sticky: true,
  bgColor: "#111827",
  textColor: "#ffffff",
  btnBgColor: "#ffffff",
  btnTextColor: "#111827",
  fontSize: "14",
  // 倒计时
  showCountdown: false,
  countdownMode: "fixed", // fixed | evergreen
  countdownEndsAt: "", // ISO 字符串
  countdownMinutes: 15,
  countdownReset: true,
  countdownExpiredText: "Deal ended",
  countdownExpiredAction: "hide", // hide | show
};

const COLOR_PRESETS = [
  {
    name: "Midnight Dark",
    bgColor: "#111827",
    textColor: "#ffffff",
    btnBgColor: "#ffffff",
    btnTextColor: "#111827",
  },
  {
    name: "Urgent Coral",
    bgColor: "#dc2626",
    textColor: "#ffffff",
    btnBgColor: "#fef2f2",
    btnTextColor: "#b91c1c",
  },
  {
    name: "Emerald Forest",
    bgColor: "#065f46",
    textColor: "#ffffff",
    btnBgColor: "#ecfdf5",
    btnTextColor: "#065f46",
  },
  {
    name: "Soft Cream",
    bgColor: "#fef3c7",
    textColor: "#78350f",
    btnBgColor: "#78350f",
    btnTextColor: "#ffffff",
  },
];

const COLOR_FIELDS = [
  { key: "bgColor", label: "Background color" },
  { key: "textColor", label: "Text color" },
  { key: "btnBgColor", label: "Button background" },
  { key: "btnTextColor", label: "Button text color" },
];

/** ISO -> "2026-12-14T23:30"，喂给 datetime-local 输入框 */
function toLocalInput(value) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}

/** "2026-12-14T23:30" -> UTC ISO；无效返回空串 */
function localToIso(value) {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString();
}

export const loader = async ({ request }) => {
  const { admin, session } = await authenticate.admin(request);

  let savedSettings = { ...DEFAULT_SETTINGS };
  let products = [];

  try {
    const response = await admin.graphql(`
      #graphql
      query GetDeadlineBarData {
        currentAppInstallation {
          id
          metafield(namespace: "settingdeadlinebar", key: "settings") {
            value
          }
        }
        products(first: 25, sortKey: UPDATED_AT, reverse: true) {
          edges {
            node {
              id
              title
              handle
              status
            }
          }
        }
      }
    `);

    const result = await response.json();
    const rawValue =
      result?.data?.currentAppInstallation?.metafield?.value;

    if (rawValue) {
      const parsed = JSON.parse(rawValue);
      savedSettings = { ...DEFAULT_SETTINGS, ...parsed };
    }

    const edges = result?.data?.products?.edges || [];
    products = edges
      .map((edge) => edge.node)
      .filter((p) => p.status === "ACTIVE")
      .map((p) => ({
        label: p.title,
        value: p.handle,
      }));
  } catch (error) {
    console.error("Failed to load deadline bar settings:", error);
  }

  return {
    shop: session.shop,
    settings: savedSettings,
    products,
  };
};

export const action = async ({ request }) => {
  const { admin } = await authenticate.admin(request);

  try {
    const formData = await request.formData();
    const rawSettings = formData.get("settings");
    const parsedSettings = JSON.parse(rawSettings);

    // 倒计时校验：固定模式必须给合法截止时间
    if (
      parsedSettings.showCountdown &&
      parsedSettings.countdownMode === "fixed"
    ) {
      const t = parsedSettings.countdownEndsAt
        ? new Date(parsedSettings.countdownEndsAt)
        : null;
      if (!t || Number.isNaN(t.getTime())) {
        return { ok: false, error: "Countdown needs a valid deadline." };
      }
    }

    const installRes = await admin.graphql(`
      #graphql
      query GetAppInstallationId {
        currentAppInstallation {
          id
        }
      }
    `);
    const installData = await installRes.json();
    const ownerId = installData?.data?.currentAppInstallation?.id;

    if (!ownerId) {
      return { ok: false, error: "Unable to resolve app installation ID." };
    }

    const mutationRes = await admin.graphql(
      `
      #graphql
      mutation SaveDeadlineBarSettings($metafields: [MetafieldsSetInput!]!) {
        metafieldsSet(metafields: $metafields) {
          metafields {
            id
            namespace
            key
          }
          userErrors {
            field
            message
          }
        }
      }
    `,
      {
        variables: {
          metafields: [
            {
              ownerId,
              namespace: "settingdeadlinebar",
              key: "settings",
              type: "json",
              value: JSON.stringify(parsedSettings),
            },
          ],
        },
      }
    );

    const mutationData = await mutationRes.json();
    const userErrors =
      mutationData?.data?.metafieldsSet?.userErrors || [];

    if (userErrors.length > 0) {
      return { ok: false, error: userErrors[0].message };
    }

    return { ok: true };
  } catch (error) {
    console.error("Failed to save settings:", error);
    return { ok: false, error: "Failed to save settings. Please try again." };
  }
};

export default function DeadlineBarAdmin() {
  const { shop, settings, products } = useLoaderData();
  const actionData = useActionData();
  const submit = useSubmit();
  const navigation = useNavigation();

  const isSaving = navigation.state === "submitting";
  const [form, setForm] = useState(settings);
  const [showBanner, setShowBanner] = useState(false);

  useEffect(() => {
    if (actionData) {
      setShowBanner(true);
    }
  }, [actionData]);

  // 服务器不知道浏览器时区，挂载后把 ISO 截止时间换成本地时间回填
  useEffect(() => {
    if (settings.countdownEndsAt) {
      setForm((prev) => ({
        ...prev,
        countdownEndsAt: toLocalInput(settings.countdownEndsAt),
      }));
    }
  }, [settings.countdownEndsAt]);

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleLinkTypeChange = (newType) => {
    if (newType === "none") {
      setForm((prev) => ({
        ...prev,
        linkType: "none",
        linkUrl: "",
      }));
    } else if (newType === "product") {
      const firstHandle =
        form.selectedProductHandle || (products[0]?.value ?? "");
      setForm((prev) => ({
        ...prev,
        linkType: "product",
        selectedProductHandle: firstHandle,
        linkUrl: firstHandle ? `/products/${firstHandle}` : "",
      }));
    } else {
      setForm((prev) => ({
        ...prev,
        linkType: "custom",
        linkUrl: prev.linkUrl || "/collections/all",
      }));
    }
  };

  const handleProductSelect = (handle) => {
    setForm((prev) => ({
      ...prev,
      selectedProductHandle: handle,
      linkUrl: handle ? `/products/${handle}` : "",
    }));
  };

  const applyPreset = (preset) => {
    setForm((prev) => ({
      ...prev,
      bgColor: preset.bgColor,
      textColor: preset.textColor,
      btnBgColor: preset.btnBgColor,
      btnTextColor: preset.btnTextColor,
    }));
  };

  const handleSave = () => {
    setShowBanner(false);
    // datetime-local 是本地时间，转成 UTC ISO 再存，避免服务器时区偏移
    const payload = {
      ...form,
      countdownEndsAt: localToIso(form.countdownEndsAt),
    };
    submit({ settings: JSON.stringify(payload) }, { method: "post" });
  };

  const themeEditorUrl = `https://${shop}/admin/themes/current/editor?context=apps`;

  const productOptions = [
    { label: "-- Choose a store product --", value: "" },
    ...products,
  ];

  return (
    <Page
      title="Setting Deadline Bar"
      subtitle="Display a customizable promotional banner across the top of your storefront"
      primaryAction={{
        content: isSaving ? "Saving..." : "Save settings",
        onAction: handleSave,
        loading: isSaving,
      }}
      secondaryActions={[
        {
          content: "Enable in Theme Editor",
          url: themeEditorUrl,
          external: true,
        },
      ]}
    >
      <BlockStack gap="500">
        {showBanner && actionData?.ok && (
          <Banner
            title="Deadline bar settings saved"
            tone="success"
            onDismiss={() => setShowBanner(false)}
          >
            <p>
              Your changes are live. Make sure the{" "}
              <strong>Setting Deadline Bar</strong> app embed is toggled ON in{" "}
              <a href={themeEditorUrl} target="_blank" rel="noreferrer">
                Theme Editor &rarr; App embeds
              </a>
              .
            </p>
          </Banner>
        )}

        {showBanner && actionData?.ok === false && (
          <Banner
            title="Could not save settings"
            tone="critical"
            onDismiss={() => setShowBanner(false)}
          >
            <p>{actionData.error}</p>
          </Banner>
        )}

        {/* Live Preview Card */}
        <Card>
          <BlockStack gap="300">
            <InlineStack align="space-between" blockAlign="center">
              <Text as="h2" variant="headingMd">
                Live Storefront Preview
              </Text>
              <Badge tone={form.active ? "success" : "subdued"}>
                {form.active ? "Active" : "Disabled"}
              </Badge>
            </InlineStack>

            <Box
              borderWidth="025"
              borderColor="border"
              borderRadius="200"
              overflowX="hidden"
              overflowY="hidden"
            >
              {/* Simulated Bar */}
              <div
                style={{
                  backgroundColor: form.bgColor,
                  color: form.textColor,
                  fontSize: `${form.fontSize}px`,
                  padding: "11px 40px 11px 16px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexWrap: "wrap",
                  gap: "10px",
                  position: "relative",
                  textAlign: "center",
                  opacity: form.active ? 1 : 0.45,
                }}
              >
                <span style={{ fontWeight: 500 }}>
                  {form.message || "Your message appears here"}
                  {form.linkType !== "none" &&
                  form.linkUrl &&
                  !form.ctaText
                    ? " →"
                    : ""}
                </span>

                {form.showCountdown && (
                  <span
                    style={{
                      fontVariantNumeric: "tabular-nums",
                      fontWeight: 700,
                      fontSize: "16px",
                      letterSpacing: "0.02em",
                      padding: "2px 8px",
                      borderRadius: "6px",
                      background: "rgba(255,255,255,0.16)",
                    }}
                  >
                    02 : 14 : 59
                  </span>
                )}

                {form.linkType !== "none" &&
                  form.linkUrl &&
                  form.ctaText && (
                    <span
                      style={{
                        backgroundColor: form.btnBgColor,
                        color: form.btnTextColor,
                        fontSize: "12px",
                        fontWeight: 700,
                        padding: "4px 12px",
                        borderRadius: "999px",
                        lineHeight: 1.3,
                      }}
                    >
                      {form.ctaText}
                    </span>
                  )}

                {form.dismissible && (
                  <span
                    style={{
                      position: "absolute",
                      right: "14px",
                      top: "50%",
                      transform: "translateY(-50%)",
                      opacity: 0.75,
                      fontSize: "18px",
                    }}
                  >
                    &times;
                  </span>
                )}
              </div>

              {/* Simulated Store Header */}
              <div
                style={{
                  background: "#ffffff",
                  padding: "14px 20px",
                  borderTop: "1px solid #e5e7eb",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  color: "#6b7280",
                  fontSize: "12px",
                }}
              >
                <strong style={{ color: "#111827", fontSize: "14px" }}>
                  YOUR STORE
                </strong>
                <span>Home &nbsp;&nbsp; Catalog &nbsp;&nbsp; Contact</span>
                <span>Cart (0)</span>
              </div>
            </Box>
          </BlockStack>
        </Card>

        {/* Countdown Settings */}
        <Card>
          <BlockStack gap="400">
            <InlineStack align="space-between" blockAlign="center">
              <Text as="h2" variant="headingMd">
                Countdown
              </Text>
              <Badge tone={form.showCountdown ? "success" : "subdued"}>
                {form.showCountdown ? "On" : "Off"}
              </Badge>
            </InlineStack>

            <Checkbox
              label="Show a countdown in the bar"
              checked={form.showCountdown}
              onChange={(val) => updateField("showCountdown", val)}
              helpText="Turns the bar into a deadline bar: message + ticking timer."
            />

            {form.showCountdown && (
              <>
                <Select
                  label="Countdown mode"
                  options={[
                    {
                      label: "Fixed deadline — ends for everyone at once",
                      value: "fixed",
                    },
                    {
                      label: "Evergreen — each visitor gets their own timer",
                      value: "evergreen",
                    },
                  ]}
                  value={form.countdownMode}
                  onChange={(val) => updateField("countdownMode", val)}
                  helpText={
                    form.countdownMode === "evergreen"
                      ? "Starts when a visitor first lands, then counts down. Never really expires."
                      : "Everyone sees the same deadline. The bar hides or switches when it passes."
                  }
                />

                {form.countdownMode === "fixed" ? (
                  <TextField
                    label="Deadline"
                    type="datetime-local"
                    value={form.countdownEndsAt}
                    onChange={(val) => updateField("countdownEndsAt", val)}
                    autoComplete="off"
                    helpText="Filled in your local timezone"
                  />
                ) : (
                  <BlockStack gap="300">
                    <TextField
                      label="Countdown length (minutes)"
                      type="number"
                      min={1}
                      max={1440}
                      value={String(form.countdownMinutes ?? 15)}
                      onChange={(val) =>
                        updateField("countdownMinutes", Number(val) || 15)
                      }
                      autoComplete="off"
                    />
                    <Checkbox
                      label="Restart the timer for returning visitors"
                      checked={form.countdownReset}
                      onChange={(val) => updateField("countdownReset", val)}
                    />
                  </BlockStack>
                )}

                <Divider />

                <Select
                  label="When the countdown ends"
                  options={[
                    { label: "Hide the whole bar", value: "hide" },
                    { label: "Show an ended message", value: "show" },
                  ]}
                  value={form.countdownExpiredAction}
                  onChange={(val) => updateField("countdownExpiredAction", val)}
                />

                {form.countdownExpiredAction === "show" && (
                  <TextField
                    label="Ended message"
                    value={form.countdownExpiredText}
                    onChange={(val) =>
                      updateField("countdownExpiredText", val)
                    }
                    autoComplete="off"
                  />
                )}
              </>
            )}
          </BlockStack>
        </Card>

        <Layout>
          {/* Left Column: Content & Link */}
          <Layout.Section>
            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">
                  Content &amp; Link Settings
                </Text>

                <Checkbox
                  label="Enable bar on storefront"
                  checked={form.active}
                  onChange={(val) => updateField("active", val)}
                />

                <TextField
                  label="Bar text"
                  value={form.message}
                  onChange={(val) => updateField("message", val)}
                  placeholder="e.g. Welcome to our store!"
                  autoComplete="off"
                />

                <Divider />

                <Select
                  label="Call-to-action link destination"
                  options={[
                    { label: "No link (text only)", value: "none" },
                    {
                      label: "Link to a store product",
                      value: "product",
                    },
                    {
                      label: "Custom URL or collection path",
                      value: "custom",
                    },
                  ]}
                  value={form.linkType}
                  onChange={handleLinkTypeChange}
                />

                {form.linkType === "product" && (
                  <Select
                    label="Select product"
                    options={productOptions}
                    value={form.selectedProductHandle}
                    onChange={handleProductSelect}
                    helpText={
                      form.linkUrl
                        ? `Target URL: ${form.linkUrl}`
                        : "Pick an active product from your catalog"
                    }
                  />
                )}

                {form.linkType === "custom" && (
                  <TextField
                    label="Destination URL"
                    value={form.linkUrl}
                    onChange={(val) => updateField("linkUrl", val)}
                    placeholder="/collections/all or https://..."
                    autoComplete="off"
                  />
                )}

                {form.linkType !== "none" && (
                  <>
                    <TextField
                      label="Button label (optional)"
                      value={form.ctaText}
                      onChange={(val) => updateField("ctaText", val)}
                      placeholder="e.g. Explore"
                      helpText="Leave blank to make the entire message clickable."
                      autoComplete="off"
                    />

                    <Checkbox
                      label="Open link in a new tab"
                      checked={form.openInNewTab}
                      onChange={(val) => updateField("openInNewTab", val)}
                    />
                  </>
                )}

                <Divider />

                <BlockStack gap="200">
                  <Checkbox
                    label="Keep bar sticky at the top when scrolling"
                    checked={form.sticky}
                    onChange={(val) => updateField("sticky", val)}
                  />
                  <Checkbox
                    label="Allow visitors to close (dismiss) the bar"
                    checked={form.dismissible}
                    onChange={(val) => updateField("dismissible", val)}
                  />
                </BlockStack>
              </BlockStack>
            </Card>
          </Layout.Section>

          {/* Right Column: Design & Colors */}
          <Layout.Section variant="oneThird">
            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">
                  Design &amp; Colors
                </Text>

                <BlockStack gap="200">
                  <Text as="p" variant="bodySm" tone="subdued">
                    Quick color presets
                  </Text>
                  <InlineStack gap="200" wrap>
                    {COLOR_PRESETS.map((preset) => (
                      <Button
                        key={preset.name}
                        size="slim"
                        onClick={() => applyPreset(preset)}
                      >
                        {preset.name}
                      </Button>
                    ))}
                  </InlineStack>
                </BlockStack>

                <Divider />

                <BlockStack gap="300">
                  {COLOR_FIELDS.map(({ key, label }) => (
                    <div
                      key={key}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "12px",
                      }}
                    >
                      <Text as="span" variant="bodyMd">
                        {label}
                      </Text>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "10px",
                          width: "112px",
                          flexShrink: 0,
                        }}
                      >
                        <input
                          type="color"
                          value={form[key]}
                          onChange={(e) => updateField(key, e.target.value)}
                          style={{
                            width: "32px",
                            height: "32px",
                            border: "1px solid #d1d5db",
                            borderRadius: "6px",
                            cursor: "pointer",
                            padding: "2px",
                            backgroundColor: "#ffffff",
                            flexShrink: 0,
                          }}
                        />
                        <span
                          style={{
                            fontFamily:
                              "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                            fontSize: "13px",
                            color: "#6b7280",
                            textTransform: "lowercase",
                          }}
                        >
                          {form[key]}
                        </span>
                      </div>
                    </div>
                  ))}
                </BlockStack>

                <Select
                  label="Font size"
                  options={[
                    { label: "12px (Compact)", value: "12" },
                    { label: "13px (Small)", value: "13" },
                    { label: "14px (Default)", value: "14" },
                    { label: "15px (Medium)", value: "15" },
                    { label: "16px (Large)", value: "16" },
                  ]}
                  value={form.fontSize}
                  onChange={(val) => updateField("fontSize", val)}
                />
              </BlockStack>
            </Card>
          </Layout.Section>
        </Layout>
      </BlockStack>
    </Page>
  );
}
