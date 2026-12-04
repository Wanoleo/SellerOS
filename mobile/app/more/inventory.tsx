import { TranslatedText } from "../../src/components/TranslatedText";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ApiError } from "../../src/api/client";
import { ProductView } from "../../src/api/types";
import { AppIcon } from "../../src/components/AppIcon";
import {
  EmptyCard,
  ErrorCard,
  ModeAndStatusBanners,
  SkeletonBlock,
} from "../../src/components/StateViews";
import { StatusPill } from "../../src/components/StatusPill";
import { useI18n } from "../../src/i18n/context";
import { usePreviewStore } from "../../src/preview/PreviewDataStore";
import { PREVIEW_RECOMMENDATIONS } from "../../src/preview/fixtures";
import { useSession } from "../../src/state/sessionContext";
import { AIAdvisory } from "../../src/components/AIAdvisory";
import {
  buttonHoverLift,
  darkGlassChip,
  glassCardHover,
  glassCardSubtle,
} from "../../src/theme/glass";
import {
  colors,
  radius,
  spacing,
  touchTarget,
  typography,
} from "../../src/theme/tokens";
import { formatPkr, parsePkr } from "../../src/utils/money";
import { parseVariantAttributes, variantText } from "../../../shared/catalog";
import { PhotoUpload } from "../../src/components/PhotoUpload";

export default function InventoryScreen() {
  const router = useRouter();
  const { t, isRtl, copy } = useI18n();
  const { mode, sellerId, isOffline, apiClient } = useSession();
  const preview = usePreviewStore();
  const queryClient = useQueryClient();
  const isPreview = mode === "preview";

  const [modalVisible, setModalVisible] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductView | null>(
    null,
  );
  const [nameInput, setNameInput] = useState("");
  const [priceRupees, setPriceRupees] = useState("");
  const [floorRupees, setFloorRupees] = useState("");
  const [stockInput, setStockInput] = useState("");
  const [formErr, setFormErr] = useState<string | null>(null);
  const [photos, setPhotos] = useState<string[]>([]);
  const [parent, setParent] = useState("");
  const [attributes, setAttributes] = useState("");

  const productsQuery = useQuery({
    queryKey: ["seller", sellerId, "products"],
    queryFn: () => apiClient.listProducts({ limit: 50 }),
    enabled: !isPreview && !isOffline,
  });

  const recsQuery = useQuery({
    queryKey: ["seller", sellerId, "inventory-recommendations"],
    queryFn: () => apiClient.getInventoryRecommendations(),
    enabled: !isPreview && !isOffline,
  });

  const products = useMemo(
    () => (isPreview ? preview.products : (productsQuery.data?.items ?? [])),
    [isPreview, preview.products, productsQuery.data?.items],
  );

  const recommendations = isPreview
    ? PREVIEW_RECOMMENDATIONS
    : (recsQuery.data ?? []);

  const openCreateModal = () => {
    setPhotos([]);
    setParent("");
    setAttributes("");
    setEditingProduct(null);
    setNameInput("");
    setPriceRupees("2500");
    setFloorRupees("2200");
    setStockInput("10");
    setFormErr(null);
    setModalVisible(true);
  };

  const openEditModal = (prod: ProductView) => {
    setPhotos(prod.photo_evidence_ids ?? []);
    setParent(prod.variant_of ?? "");
    setAttributes(variantText(prod.variant_attributes));
    setEditingProduct(prod);
    setNameInput(prod.name);
    setPriceRupees(
      `${BigInt(prod.price_paisa) / 100n}.${(BigInt(prod.price_paisa) % 100n).toString().padStart(2, "0")}`,
    );
    setFloorRupees(
      `${BigInt(prod.floor_price_paisa) / 100n}.${(BigInt(prod.floor_price_paisa) % 100n).toString().padStart(2, "0")}`,
    );
    setStockInput(String(prod.stock));
    setFormErr(null);
    setModalVisible(true);
  };

  const saveMutation = useMutation({
    mutationFn: async (archive: boolean = false) => {
      const cleanName = nameInput.trim();
      const pricePaisa = parsePkr(priceRupees, true);
      const floorPaisa = parsePkr(floorRupees, true);
      const stockN = /^\d+$/.test(stockInput.trim()) ? Number(stockInput) : NaN;
      const variantAttributes = parseVariantAttributes(attributes);

      if (!cleanName) throw new Error("Product name is required.");
      if (floorPaisa > pricePaisa) {
        throw new Error("Floor price must be <= selling price.");
      }
      if (!Number.isSafeInteger(stockN) || stockN < 0)
        throw new Error("Valid stock integer required.");

      if (editingProduct) {
        const updatePayload = {
          name: cleanName,
          price_paisa: pricePaisa,
          floor_price_paisa: floorPaisa,
          stock: stockN,
          low_stock_threshold: editingProduct.low_stock_threshold ?? 3,
          expected_version: editingProduct.version,
          archived: archive,
          photo_evidence_ids: photos,
          variant_of: parent || null,
          variant_attributes: variantAttributes,
          unit_cost_paisa: editingProduct.unit_cost_paisa ?? null,
        };
        if (isPreview) {
          preview.updateProductPreview(editingProduct.id, updatePayload);
          return null;
        }
        return apiClient.updateProduct(editingProduct.id, updatePayload);
      }

      const createPayload = {
        name: cleanName,
        price_paisa: pricePaisa,
        floor_price_paisa: floorPaisa,
        stock: stockN,
        low_stock_threshold: 3,
        photo_evidence_ids: photos,
        variant_of: parent || null,
        variant_attributes: variantAttributes,
      };
      if (isPreview) {
        return preview.createProductPreview(createPayload);
      }
      return apiClient.createProduct(createPayload);
    },
    onSuccess: async () => {
      setModalVisible(false);
      setFormErr(null);
      if (!isPreview) {
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "products"],
        });
      }
    },
    onError: (err) => {
      if (err instanceof ApiError && err.isForbidden) {
        setFormErr(t.forbiddenBody);
      } else {
        setFormErr(
          err instanceof Error ? err.message : "Could not save product.",
        );
      }
    },
  });

  const totalStock = products.reduce((s, p) => s + p.stock, 0);
  const totalReserved = products.reduce((s, p) => s + p.reserved, 0);
  const lowStockCount = products.filter((p) => p.low_stock).length;
  const error = !isPreview ? (productsQuery.error as ApiError | null) : null;

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={[styles.navBar, isRtl && styles.rowRtl]}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel={copy("Back")}
          style={styles.backBtn}
        >
          <AppIcon
            name={isRtl ? "arrow-right" : "arrow-left"}
            size={20}
            color={colors.textPrimary}
          />
        </Pressable>
        <Text style={styles.navTitle}>{t.moreInventory}</Text>
        <Pressable
          onPress={openCreateModal}
          accessibilityRole="button"
          accessibilityLabel={copy("Add product")}
          style={({ hovered, pressed }) => [
            styles.addPillBtn,
            hovered && buttonHoverLift,
            pressed && styles.pressed,
          ]}
        >
          <AppIcon
            name="plus"
            size={14}
            color={colors.textOnPrimary}
            strokeWidth={2.5}
          />
          <Text style={styles.addPillText}>
            <TranslatedText text={"Add"} />
          </Text>
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={!isPreview && productsQuery.isRefetching}
            onRefresh={() => void productsQuery.refetch()}
            tintColor={colors.ink}
          />
        }
      >
        <ModeAndStatusBanners isOffline={isOffline} />
        <AIAdvisory
          task="restock"
          productNames={Object.fromEntries(
            products.map((item) => [item.id, item.name]),
          )}
        />
        {error ? (
          <ErrorCard
            message={error.message}
            requestId={error.requestId}
            onRetry={() => void productsQuery.refetch()}
          />
        ) : null}

        {/* Obsidian Inventory Summary Hero */}
        <View style={styles.heroCard}>
          <Text style={styles.heroCaption}>
            <TranslatedText text={"Catalog & Reservations"} />
          </Text>
          <Text style={styles.heroTitle}>
            {products.length} <TranslatedText text={"Active SKUs"} leading />
          </Text>
          <View style={[styles.statsRow, isRtl && styles.rowRtl]}>
            <View style={[styles.statPill, darkGlassChip]}>
              <Text style={styles.statNum}>{totalStock}</Text>
              <Text style={styles.statLabel}>
                <TranslatedText text={"In stock"} />
              </Text>
            </View>
            <View style={[styles.statPill, darkGlassChip]}>
              <Text style={styles.statNum}>{totalReserved}</Text>
              <Text style={styles.statLabel}>
                <TranslatedText text={"Reserved"} />
              </Text>
            </View>
            <View style={[styles.statPill, darkGlassChip]}>
              <Text style={styles.statNum}>{lowStockCount}</Text>
              <Text style={styles.statLabel}>
                <TranslatedText text={"Low stock"} />
              </Text>
            </View>
          </View>
        </View>

        {/* Restock Recommendations */}
        {recommendations.length > 0 ? (
          <View style={[styles.outerTray, glassCardSubtle]}>
            <View style={[styles.rowCenter, isRtl && styles.rowRtl]}>
              <AppIcon name="sparkles" size={15} color={colors.amber} />
              <Text style={styles.trayTitle}>
                <TranslatedText text={"Restock Recommendations"} />
              </Text>
            </View>
            <View style={styles.innerCard}>
              {recommendations.map((rec, idx) => (
                <View key={idx} style={styles.recRow}>
                  <Text style={styles.recName}>
                    {String(rec.name ?? rec.product_id ?? "Catalog item")}{" "}
                    <TranslatedText text={"· Suggest +"} leading />
                    {String(rec.recommended_order_qty ?? 10)}{" "}
                    <TranslatedText text={"units"} leading />
                  </Text>
                  {rec.reason ? (
                    <Text style={styles.meta}>{String(rec.reason)}</Text>
                  ) : null}
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {/* Catalog List */}
        {!isPreview && productsQuery.isLoading ? (
          <>
            <SkeletonBlock height={96} />
            <SkeletonBlock height={96} />
          </>
        ) : products.length === 0 ? (
          <EmptyCard icon="layers" message="No products in catalog." />
        ) : (
          products.map((item) => {
            const availPct =
              item.stock > 0
                ? Math.min(
                    100,
                    Math.round((item.available_stock / item.stock) * 100),
                  )
                : 0;
            return (
              <Pressable
                key={item.id}
                onPress={() => openEditModal(item)}
                accessibilityRole="button"
                style={({ hovered, pressed }) => [
                  styles.prodCard,
                  glassCardSubtle,
                  hovered && glassCardHover,
                  pressed && styles.pressed,
                ]}
              >
                <View style={[styles.rowBetween, isRtl && styles.rowRtl]}>
                  <Text style={styles.name} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <StatusPill
                    label={
                      item.low_stock
                        ? "Low stock"
                        : `${item.available_stock} available`
                    }
                    tone={item.low_stock ? "amber" : "emerald"}
                    icon={item.low_stock ? "alert-circle" : "check-circle"}
                  />
                </View>

                <View style={[styles.rowBetween, isRtl && styles.rowRtl]}>
                  <Text style={styles.price}>
                    {formatPkr(item.price_paisa)}{" "}
                    <Text style={styles.floorText}>
                      <TranslatedText text={"(Floor"} trailing />
                      {formatPkr(item.floor_price_paisa)})
                    </Text>
                  </Text>
                  <View style={styles.editBadge}>
                    <AppIcon
                      name="edit"
                      size={12}
                      color={colors.textSecondary}
                    />
                    <Text style={styles.editText}>
                      <TranslatedText text={"Edit"} />
                    </Text>
                  </View>
                </View>

                <View style={styles.barTrack}>
                  <View
                    style={[
                      styles.barFill,
                      {
                        width: `${availPct}%`,
                        backgroundColor: item.low_stock
                          ? "#D97706"
                          : colors.emerald,
                      },
                    ]}
                  />
                </View>

                <Text style={styles.meta}>
                  <TranslatedText text={"Total stock:"} trailing />
                  {item.stock}{" "}
                  <TranslatedText text={"· Reserved:"} leading trailing />
                  {item.reserved} · v{item.version}
                </Text>
              </Pressable>
            );
          })
        )}
      </ScrollView>

      {/* Owner Create / Edit Product Modal */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.backdrop}>
          <ScrollView style={styles.sheet} keyboardShouldPersistTaps="handled">
            <View style={[styles.rowBetween, isRtl && styles.rowRtl]}>
              <Text style={styles.sheetTitle}>
                {editingProduct
                  ? "Edit Catalog Product"
                  : "New Catalog Product"}
              </Text>
              <Pressable
                onPress={() => setModalVisible(false)}
                accessibilityRole="button"
                style={styles.closeCircle}
              >
                <AppIcon name="x" size={17} color={colors.textSecondary} />
              </Pressable>
            </View>

            <Text style={styles.meta}>
              <TranslatedText
                text={
                  "Owner-only action. Floor price is strictly enforced in code against customer negotiation."
                }
              />
            </Text>

            <TextInput
              value={nameInput}
              onChangeText={setNameInput}
              placeholder={copy("Product title (e.g. Pistachio Kunafa Box)")}
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />

            <View style={styles.twoCols}>
              <View style={styles.flex}>
                <Text style={styles.fieldLabel}>
                  <TranslatedText text={"Price (PKR)"} />
                </Text>
                <TextInput
                  value={priceRupees}
                  onChangeText={setPriceRupees}
                  keyboardType="number-pad"
                  style={styles.input}
                />
              </View>
              <View style={styles.flex}>
                <Text style={styles.fieldLabel}>
                  <TranslatedText text={"Floor Price (PKR)"} />
                </Text>
                <TextInput
                  value={floorRupees}
                  onChangeText={setFloorRupees}
                  keyboardType="number-pad"
                  style={styles.input}
                />
              </View>
            </View>

            <View>
              <Text style={styles.fieldLabel}>
                <TranslatedText text={"Total Stock Units"} />
              </Text>
              <TextInput
                value={stockInput}
                onChangeText={setStockInput}
                keyboardType="number-pad"
                style={styles.input}
              />
            </View>

            <Text style={styles.fieldLabel}>
              <TranslatedText
                text={"Base product for this variant (optional)"}
              />
            </Text>
            <TextInput
              accessibilityLabel={copy("Base product ID")}
              placeholder={copy("Leave blank for base product")}
              placeholderTextColor={colors.textMuted}
              style={styles.input}
              value={parent}
              onChangeText={setParent}
              editable={!editingProduct && !saveMutation.isPending}
            />
            {!editingProduct &&
              products
                .filter((product) => !product.variant_of && !product.archived)
                .map((product) => (
                  <Pressable
                    key={product.id}
                    accessibilityRole="button"
                    style={{ minHeight: 44, padding: 8 }}
                    onPress={() => setParent(product.id)}
                  >
                    <Text style={styles.meta}>{product.name}</Text>
                  </Pressable>
                ))}
            <Text style={styles.fieldLabel}>
              <TranslatedText
                text={"Variant attributes (one Key=Value per line)"}
              />
            </Text>
            <TextInput
              accessibilityLabel={copy("Variant attributes")}
              multiline
              placeholder={"Size=Large\nFlavor=Chocolate"}
              placeholderTextColor={colors.textMuted}
              style={styles.input}
              value={attributes}
              onChangeText={setAttributes}
              maxLength={1000}
              editable={!saveMutation.isPending}
            />
            <Text style={styles.fieldLabel}>
              <TranslatedText text={"Private catalog photos ("} />
              {photos.length}/8)
            </Text>
            {photos.map((id) => (
              <Pressable
                key={id}
                accessibilityRole="button"
                style={{ minHeight: 44, padding: 8 }}
                disabled={saveMutation.isPending}
                onPress={() =>
                  setPhotos((current) =>
                    current.filter((value) => value !== id),
                  )
                }
              >
                <Text style={styles.meta}>
                  <TranslatedText text={"Remove photo"} trailing />
                  {id.slice(0, 12)}
                </Text>
              </Pressable>
            ))}
            <PhotoUpload
              disabled={photos.length >= 8 || saveMutation.isPending}
              uploaded={(id) =>
                setPhotos((current) =>
                  [...new Set([...current, id])].slice(0, 8),
                )
              }
            />
            {formErr ? <ErrorCard message={formErr} /> : null}

            <Pressable
              onPress={() => saveMutation.mutate(false)}
              disabled={isOffline || saveMutation.isPending}
              accessibilityRole="button"
              style={styles.saveBtn}
            >
              <Text style={styles.saveBtnText}>
                {editingProduct ? "Save Changes" : "Create Product"}
              </Text>
            </Pressable>

            {editingProduct ? (
              <Pressable
                onPress={() => saveMutation.mutate(true)}
                disabled={isOffline || saveMutation.isPending}
                accessibilityRole="button"
                style={styles.archiveBtn}
              >
                <AppIcon name="trash" size={15} color={colors.red} />
                <Text style={styles.archiveBtnText}>
                  <TranslatedText text={"Archive Product"} />
                </Text>
              </Pressable>
            ) : null}
          </ScrollView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  rowRtl: { flexDirection: "row-reverse" },
  rowCenter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 4,
  },
  navBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  backBtn: {
    minWidth: touchTarget.minWidth,
    minHeight: touchTarget.minHeight,
    alignItems: "center",
    justifyContent: "center",
  },
  navTitle: { ...typography.screenTitle, color: colors.textPrimary },
  addPillBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.ink,
    borderRadius: radius.pill,
    paddingHorizontal: 13,
    minHeight: 38,
    marginRight: 6,
  },
  addPillText: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.textOnPrimary,
  },
  content: {
    paddingHorizontal: spacing.screen,
    paddingBottom: spacing.xl,
    gap: 12,
  },
  heroCard: {
    backgroundColor: colors.ink,
    borderRadius: radius.xl,
    padding: 20,
    gap: 8,
  },
  heroCaption: { ...typography.caption, color: colors.textOnDarkMuted },
  heroTitle: { ...typography.heroTitle, color: colors.textOnPrimary },
  statsRow: { flexDirection: "row", gap: 8, marginTop: 4 },
  statPill: {
    flex: 1,
    borderRadius: radius.md,
    paddingVertical: 8,
    alignItems: "center",
    gap: 2,
  },
  statNum: { ...typography.sectionTitle, color: colors.textOnPrimary },
  statLabel: { ...typography.micro, color: colors.textOnDarkMuted },
  outerTray: { borderRadius: radius.xl - 4, padding: 12, gap: 8 },
  trayTitle: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  innerCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg - 4,
    padding: spacing.md,
    gap: 6,
  },
  recRow: { gap: 2 },
  recName: {
    ...typography.bodyMedium,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  prodCard: {
    borderRadius: radius.lg + 2,
    padding: spacing.md,
    gap: 9,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.xs,
  },
  name: {
    ...typography.cardTitle,
    fontWeight: "700",
    color: colors.textPrimary,
    flex: 1,
  },
  price: {
    ...typography.cardTitle,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  floorText: {
    ...typography.caption,
    fontWeight: "500",
    color: colors.textSecondary,
  },
  editBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  editText: {
    ...typography.micro,
    fontWeight: "600",
    color: colors.textSecondary,
  },
  barTrack: {
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: "#E5E7EF",
    overflow: "hidden",
  },
  barFill: { height: "100%", borderRadius: radius.pill },
  meta: { ...typography.caption, color: colors.textSecondary },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 17, 21, 0.45)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.screen,
    gap: 12,
  },
  sheetTitle: { ...typography.sectionTitle, color: colors.textPrimary },
  closeCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.tray,
    alignItems: "center",
    justifyContent: "center",
  },
  twoCols: { flexDirection: "row", gap: 10 },
  fieldLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    marginBottom: 4,
  },
  input: {
    minHeight: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.tray,
    paddingHorizontal: spacing.md,
    color: colors.textPrimary,
    ...typography.body,
  },
  saveBtn: {
    minHeight: 50,
    borderRadius: radius.pill,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  saveBtnText: {
    ...typography.bodyMedium,
    fontWeight: "700",
    color: colors.textOnPrimary,
  },
  archiveBtn: {
    minHeight: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.redBg,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  archiveBtnText: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.red,
  },
  pressed: { opacity: 0.8 },
});
