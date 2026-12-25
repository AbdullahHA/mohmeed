import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from '../Text';
import DonutChart from '../DonutChart';
import PersonAvatar from '../PersonAvatar';
import RtlScrollRow from '../RtlScrollRow';
import TripCurrencySheet from './TripCurrencySheet';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { useAppState } from '../../context/AppState';
import { useAuth } from '../../context/AuthContext';
import { useRegion } from '../../context/RegionContext';
import { Alert } from '../../lib/alert';
import { parseNumber } from '../../lib/parseNumber';
import { supabase } from '../../lib/supabase';
import { uniqueTopic } from '../../lib/realtimeTopic';
import { formatAmount, openBalances, ownShare, tripCurrency } from '../../lib/tripExpenses';
import { BUDGET_CATEGORY_LABELS, type BudgetCategory, type Trip, type TripSettlement } from '../../types';
import type { TripMember } from '../../hooks/useTripMembers';

const CATEGORIES: BudgetCategory[] = ['hotels', 'food', 'transport', 'activities', 'other'];

const CATEGORY_COLORS: Record<BudgetCategory, string> = {
  hotels: '#2a55d8',
  food: '#e07b24',
  activities: '#1f9d63',
  transport: '#2a9bb0',
  other: '#6b55df',
};

const CATEGORY_ICONS: Record<BudgetCategory, keyof typeof Ionicons.glyphMap> = {
  hotels: 'bed-outline',
  food: 'restaurant-outline',
  activities: 'ticket-outline',
  transport: 'car-outline',
  other: 'receipt-outline',
};

const FAMILY_SHARE_NOTE = 'نصيب العائلة اللي بدون حساب ينحسب على اللي أضافهم.';

type Props = {
  trip: Trip;
  canEdit: boolean;
  isOwner: boolean;
  members: TripMember[];
  personOf: (id: string) => TripMember | undefined;
  nameOf: (id: string) => string;
  isFormer: (id: string) => boolean;
};

/** What the trip cost, each person's part of it, and who still pays whom. */
export default function TripBudgetTab({ trip, canEdit, isOwner, members, personOf, nameOf, isFormer }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { profile } = useAuth();
  const { currency: phoneCurrency } = useRegion();
  const currency = tripCurrency(trip, phoneCurrency);
  const {
    addBudgetItem,
    removeBudgetItem,
    updateTripBudget,
    addSettlement,
    refreshSettlements,
    removeSettlement,
    applyTripRealtimeChange,
  } = useAppState();
  const meId = profile?.id ?? '';
  const money = (amount: number) => `${formatAmount(amount)} ${currency.symbol}`;

  const spent = trip.budgetItems.reduce((sum, item) => sum + item.amount, 0);
  const myShare = ownShare(trip, meId);
  const balances = meId ? openBalances(trip, meId) : [];
  const paid = (trip.settlements ?? []).filter((s) => s.fromId === meId || s.toId === meId);
  const people = trip.people ?? [];
  const shared = trip.memberIds.length > 1 || people.some((p) => p.source === 'web') || balances.length > 0 || paid.length > 0;
  const familyIds = people.filter((p) => p.source === 'family').map((p) => p.id);
  const familyCounted = trip.budgetItems.some((item) => item.splitBetween.some((id) => familyIds.includes(id)));

  const totals = CATEGORIES.map((category) => ({
    category,
    total: trip.budgetItems.reduce((sum, item) => (item.category === category ? sum + item.amount : sum), 0),
  }))
    .filter(({ total }) => total > 0)
    .sort((a, b) => b.total - a.total);
  const remaining = Math.max(0, trip.budgetTotal - spent);
  const over = Math.max(0, spent - trip.budgetTotal);

  // Someone else on the trip marking a debt as paid shows here at once.
  const canSettle = trip.settlements !== undefined;
  useEffect(() => {
    if (!canSettle) return;
    refreshSettlements(trip.id);
    const channel = supabase
      .channel(uniqueTopic(`trip-settlements-${trip.id}`))
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'trip_settlements', filter: `trip_id=eq.${trip.id}` },
        (payload) => applyTripRealtimeChange(trip.id, 'trip_settlements', 'INSERT', payload.new),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip.id, canSettle]);

  const [busy, setBusy] = useState(false);
  const [choosingCurrency, setChoosingCurrency] = useState(false);
  const [totalText, setTotalText] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [category, setCategory] = useState<BudgetCategory>('hotels');
  const [label, setLabel] = useState('');
  const [amountText, setAmountText] = useState('');
  const [payerId, setPayerId] = useState<string | null>(null);
  const [leftOut, setLeftOut] = useState<string[]>([]);
  /** People without an account count only when picked. */
  const [counted, setCounted] = useState<string[]>([]);

  const payers = [...members.map((m) => m.id), ...people.filter((p) => p.kind !== 'child').map((p) => p.id)];
  const payer = payerId && payers.includes(payerId) ? payerId : meId;
  const sharers = [
    ...trip.memberIds.filter((id) => !leftOut.includes(id)),
    ...people.map((p) => p.id).filter((id) => counted.includes(id)),
  ];
  const toggleSharer = (id: string) => {
    const change = trip.memberIds.includes(id) ? setLeftOut : setCounted;
    change((prev) => (prev.includes(id) ? prev.filter((other) => other !== id) : [...prev, id]));
  };

  const saveTotal = async () => {
    const total = totalText?.trim() ? parseNumber(totalText) : 0;
    if (total === null) {
      Alert.alert('المبلغ مو واضح', 'اكتب الميزانية بالأرقام.');
      return;
    }
    const { error } = await updateTripBudget(trip.id, total);
    if (error) Alert.alert('صار خطأ', error);
    else setTotalText(null);
  };

  const saveExpense = async () => {
    const amount = parseNumber(amountText);
    if (!label.trim() || amount === null || amount <= 0) {
      Alert.alert('ناقص', 'اكتب وش المصروف وكم مبلغه.');
      return;
    }
    if (sharers.length === 0) {
      Alert.alert('ناقص', 'اختر على مين ينقسم المبلغ.');
      return;
    }
    setBusy(true);
    const saved = await addBudgetItem(trip.id, { category, label: label.trim(), amount, paidBy: payer || null, splitBetween: sharers });
    setBusy(false);
    if (!saved) {
      Alert.alert('ما انحفظت الإضافة', 'تأكد من الاتصال وحاول مرة ثانية.');
      return;
    }
    setLabel('');
    setAmountText('');
    setPayerId(null);
    setLeftOut([]);
    setCounted([]);
    setAdding(false);
  };

  const confirmRemoveExpense = (itemId: string, itemLabel: string) => {
    Alert.alert('حذف هذا المصروف؟', `بيُحذف "${itemLabel}" من الميزانية لكل الأعضاء.`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'حذف', style: 'destructive', onPress: () => removeBudgetItem(trip.id, itemId) },
    ]);
  };

  const confirmPaid = (personId: string, net: number) => {
    const amount = Math.abs(net);
    const name = nameOf(personId);
    Alert.alert('تم السداد؟', net > 0 ? `${name}: استلمت منه ${money(amount)}.` : `${name}: سلّمته ${money(amount)}.`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'تم السداد',
        onPress: async () => {
          setBusy(true);
          // The other person may have marked it already.
          const latest = await refreshSettlements(trip.id);
          const open = latest && openBalances({ ...trip, settlements: latest }, meId).find((b) => b.personId === personId);
          if (latest && Math.abs((open?.net ?? 0) - net) >= 0.01) {
            setBusy(false);
            Alert.alert('الحساب تغيّر', open ? `الباقي بينكم الآن ${money(Math.abs(open.net))}.` : `تم تسجيل السداد مع ${name} من قبل.`);
            return;
          }
          const saved = !!latest && await addSettlement(
            trip.id,
            net > 0 ? { fromId: personId, toId: meId, amount } : { fromId: meId, toId: personId, amount },
          );
          setBusy(false);
          if (!saved) Alert.alert('ما انحفظ السداد', 'تأكد من الاتصال وحاول مرة ثانية.');
        },
      },
    ]);
  };

  const confirmUndoPaid = (settlement: TripSettlement) => {
    Alert.alert('تراجع عن السداد؟', `يرجع مبلغ ${money(settlement.amount)} للحساب.`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'تراجع',
        style: 'destructive',
        onPress: async () => {
          if (!(await removeSettlement(trip.id, settlement.id))) {
            Alert.alert('ما انحفظ التغيير', 'تأكد من الاتصال وحاول مرة ثانية.');
          }
        },
      },
    ]);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.card}>
        <View style={styles.sums}>
          <View style={styles.sum}>
            <Text style={styles.sumLabel}>المصروف</Text>
            <Text style={styles.sumValue}>{money(spent)}</Text>
          </View>
          {shared ? (
            <View style={[styles.sum, styles.sumBorder]}>
              <Text style={styles.sumLabel}>نصيبك</Text>
              <Text style={styles.sumValue}>{money(myShare)}</Text>
            </View>
          ) : null}
        </View>
        {trip.budgetTotal > 0 ? (
          <View style={[styles.sums, styles.budgetSums]}>
            <View style={styles.sum}>
              <Text style={styles.sumLabel}>الميزانية</Text>
              <Text style={styles.sumValue}>{money(trip.budgetTotal)}</Text>
            </View>
            <View style={[styles.sum, styles.sumBorder]}>
              <Text style={styles.sumLabel}>{over > 0 ? 'زاد عن الميزانية' : 'الباقي'}</Text>
              <Text style={[styles.sumValue, over > 0 && styles.sumOver]}>{money(over > 0 ? over : remaining)}</Text>
            </View>
          </View>
        ) : null}
        {totals.length > 0 ? (
          <View style={styles.donutRow}>
            <View style={styles.legend}>
              {totals.map(({ category: key, total }) => (
                <LegendRow key={key} color={CATEGORY_COLORS[key]} label={BUDGET_CATEGORY_LABELS[key]} value={formatAmount(total)} />
              ))}
            </View>
            <DonutChart
              size={104}
              strokeWidth={14}
              trackColor={colors.surfaceAlt}
              segments={[
                ...totals.map(({ category: key, total }) => ({ value: total, color: CATEGORY_COLORS[key] })),
                { value: remaining, color: colors.border },
              ]}
            >
              {trip.budgetTotal > 0 ? (
                <>
                  <Text style={styles.donutValue} maxFontSizeMultiplier={1.2}>{Math.round((spent / trip.budgetTotal) * 100)}%</Text>
                  <Text style={styles.donutLabel} maxFontSizeMultiplier={1.2}>من {formatAmount(trip.budgetTotal)}</Text>
                </>
              ) : null}
            </DonutChart>
          </View>
        ) : null}
        {/* The budget field has its own currency button. */}
        {totalText === null && trip.currency !== undefined && (isOwner || trip.currency) ? (
          <TouchableOpacity
            style={styles.currencyRow}
            activeOpacity={0.7}
            disabled={!isOwner}
            accessibilityRole={isOwner ? 'button' : 'text'}
            onPress={() => setChoosingCurrency(true)}
          >
            <Ionicons name="cash-outline" size={iconSize.md} color={colors.textMuted} />
            <Text style={styles.currencyLabel}>عملة الرحلة</Text>
            <Text style={[styles.currencyValue, !trip.currency && styles.currencyUnset]}>
              {trip.currency ? `${currency.name} (${currency.symbol})` : 'اختر العملة'}
            </Text>
            {isOwner ? <Ionicons name="chevron-back" size={iconSize.sm} color={colors.textFaint} /> : null}
          </TouchableOpacity>
        ) : null}
        {!isOwner ? null : totalText === null ? (
          <TouchableOpacity
            style={styles.editTotal}
            activeOpacity={0.8}
            accessibilityRole="button"
            onPress={() => setTotalText(trip.budgetTotal > 0 ? String(trip.budgetTotal) : '')}
          >
            <Ionicons name="pencil" size={iconSize.xs} color={colors.primaryInk} />
            <Text style={styles.editTotalText}>{trip.budgetTotal > 0 ? 'عدّل ميزانية الرحلة' : 'حدد ميزانية للرحلة'}</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.budgetField}>
            <Text style={styles.formLabel}>ميزانية الرحلة كلها</Text>
            <View style={styles.inputRow}>
              <TextInput
                style={[styles.input, styles.flex]}
                accessibilityLabel="ميزانية الرحلة كلها"
                placeholder="مثال: 5000"
                placeholderTextColor={colors.textFaint}
                value={totalText}
                onChangeText={setTotalText}
                keyboardType="numeric"
                textAlign="right"
                autoFocus
              />
              {trip.currency !== undefined ? (
                <TouchableOpacity
                  style={styles.currencyButton}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`عملة الرحلة، ${currency.name}`}
                  onPress={() => setChoosingCurrency(true)}
                >
                  <Text style={styles.currencyButtonText} maxFontSizeMultiplier={1.4}>{currency.symbol}</Text>
                  <Ionicons name="chevron-down" size={iconSize.xs} color={colors.textMuted} />
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity style={styles.smallButton} activeOpacity={0.85} accessibilityRole="button" onPress={saveTotal}>
                <Text style={styles.smallButtonText}>حفظ</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>

      {balances.length > 0 || paid.length > 0 ? (
        <>
          <Text style={styles.heading}>مين يدفع لمين</Text>
          <View style={styles.list}>
            {balances.map(({ personId, net }, index) => (
              <View key={personId} style={[styles.row, index > 0 && styles.rowBorder]}>
                <PersonAvatar avatarUrl={personOf(personId)?.avatarUrl} size={40} style={isFormer(personId) && styles.former} />
                <View style={styles.flex}>
                  <Text style={styles.rowTitle}>{net > 0 ? `لك عند ${nameOf(personId)}` : `عليك إلى ${nameOf(personId)}`}</Text>
                  <Text style={[styles.rowAmount, { color: net > 0 ? colors.successDark : colors.accentDark }]}>{money(Math.abs(net))}</Text>
                </View>
                {canSettle ? (
                  <TouchableOpacity
                    style={styles.settle}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => confirmPaid(personId, net)}
                  >
                    <Text style={styles.settleText}>تم السداد</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ))}
            {paid.map((settlement, index) => {
              const otherId = settlement.fromId === meId ? settlement.toId : settlement.fromId;
              return (
                <TouchableOpacity
                  key={settlement.id}
                  style={[styles.row, (index > 0 || balances.length > 0) && styles.rowBorder]}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityHint="تراجع عن السداد"
                  onPress={() => confirmUndoPaid(settlement)}
                >
                  <PersonAvatar avatarUrl={personOf(otherId)?.avatarUrl} size={40} style={isFormer(otherId) && styles.former} />
                  <View style={styles.flex}>
                    <Text style={styles.rowTitle}>{nameOf(otherId)}</Text>
                    <Text style={styles.rowSub}>{settlement.fromId === meId ? 'سددت له' : 'سدد لك'} {money(settlement.amount)}</Text>
                  </View>
                  <Ionicons name="checkmark-circle" size={iconSize.lg} color={colors.success} />
                </TouchableOpacity>
              );
            })}
          </View>
        </>
      ) : null}
      {familyCounted ? <Text style={styles.familyNote}>{FAMILY_SHARE_NOTE}</Text> : null}

      <Text style={styles.heading}>المصاريف{trip.budgetItems.length > 0 ? ` (${trip.budgetItems.length})` : ''}</Text>
      {trip.budgetItems.length === 0 ? (
        <View style={styles.list}>
          <Text style={styles.empty}>ما فيه مصاريف بعد</Text>
        </View>
      ) : (
        <View style={styles.list}>
          {trip.budgetItems.map((item, index) => (
            <View key={item.id} style={[styles.row, index > 0 && styles.rowBorder]}>
              <View style={[styles.categoryIcon, { backgroundColor: `${CATEGORY_COLORS[item.category]}22` }]}>
                <Ionicons name={CATEGORY_ICONS[item.category]} size={iconSize.md} color={CATEGORY_COLORS[item.category]} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.rowTitle}>{item.label}</Text>
                <Text style={styles.rowSub}>
                  {item.paidBy === meId ? 'دفعته أنت' : item.paidBy ? `دفعه ${nameOf(item.paidBy)}` : BUDGET_CATEGORY_LABELS[item.category]}
                  {shared && item.splitBetween.length > 1 ? `، على ${item.splitBetween.length}` : ''}
                </Text>
              </View>
              <Text style={styles.amount}>{money(item.amount)}</Text>
              {canEdit ? (
                <TouchableOpacity
                  style={styles.removeButton}
                  activeOpacity={0.7}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel={`حذف ${item.label}`}
                  onPress={() => confirmRemoveExpense(item.id, item.label)}
                >
                  <Ionicons name="close" size={iconSize.sm} color={colors.textMuted} />
                </TouchableOpacity>
              ) : null}
            </View>
          ))}
        </View>
      )}

      {!canEdit ? null : !adding ? (
        <TouchableOpacity style={styles.openAdd} activeOpacity={0.8} accessibilityRole="button" onPress={() => setAdding(true)}>
          <Ionicons name="add" size={iconSize.md} color={colors.primaryInk} />
          <Text style={styles.openAddText}>أضف مصروف</Text>
        </TouchableOpacity>
      ) : (
        <View style={[styles.card, styles.form]}>
          <View style={styles.inputRow}>
            <TextInput
              style={[styles.input, styles.flex]}
              placeholder="مثال: عشاء أول ليلة"
              placeholderTextColor={colors.textFaint}
              value={label}
              onChangeText={setLabel}
              textAlign="right"
              maxLength={80}
              autoFocus
            />
            <TextInput
              style={[styles.input, styles.amountInput]}
              placeholder={trip.currency ? `المبلغ (${currency.symbol})` : 'المبلغ'}
              placeholderTextColor={colors.textFaint}
              value={amountText}
              onChangeText={setAmountText}
              keyboardType="numeric"
              textAlign="right"
            />
          </View>
          <RtlScrollRow contentContainerStyle={styles.chips}>
            {CATEGORIES.map((key) => (
              <Chip key={key} label={BUDGET_CATEGORY_LABELS[key]} active={category === key} onPress={() => setCategory(key)} />
            ))}
          </RtlScrollRow>
          {members.length + people.length > 1 ? (
            <>
              <Text style={styles.formLabel}>مين دفع؟</Text>
              <RtlScrollRow contentContainerStyle={styles.chips}>
                {payers.map((id) => (
                  <Chip key={id} label={nameOf(id)} active={payer === id} onPress={() => setPayerId(id)} />
                ))}
              </RtlScrollRow>
              <Text style={styles.formLabel}>على مين ينقسم؟</Text>
              <RtlScrollRow contentContainerStyle={styles.chips}>
                {[...members, ...people].map(({ id }) => (
                  <Chip
                    key={id}
                    label={nameOf(id)}
                    active={sharers.includes(id)}
                    checkable
                    onPress={() => toggleSharer(id)}
                  />
                ))}
              </RtlScrollRow>
              {counted.some((id) => familyIds.includes(id)) ? <Text style={styles.familyNote}>{FAMILY_SHARE_NOTE}</Text> : null}
            </>
          ) : null}
          <View style={styles.inputRow}>
            <TouchableOpacity style={[styles.save, busy && styles.disabled]} activeOpacity={0.85} accessibilityRole="button" disabled={busy} onPress={saveExpense}>
              {busy ? <ActivityIndicator size="small" color={colors.textOnPrimary} /> : <Text style={styles.saveText}>أضف</Text>}
            </TouchableOpacity>
            <TouchableOpacity style={styles.cancel} activeOpacity={0.8} accessibilityRole="button" onPress={() => setAdding(false)}>
              <Text style={styles.cancelText}>إلغاء</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
      {isOwner ? <TripCurrencySheet trip={trip} visible={choosingCurrency} onClose={() => setChoosingCurrency(false)} /> : null}
    </View>
  );
}

function LegendRow({ color, label, value }: { color: string; label: string; value: string }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.legendRow}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={styles.legendLabel}>{label}</Text>
      <Text style={styles.legendValue}>{value}</Text>
    </View>
  );
}

function Chip({ label, active, checkable, onPress }: { label: string; active: boolean; checkable?: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <TouchableOpacity
      style={[styles.chip, active && styles.chipActive]}
      activeOpacity={0.8}
      accessibilityRole={checkable ? 'checkbox' : 'radio'}
      accessibilityState={{ checked: active }}
      onPress={onPress}
    >
      {checkable && active ? <Ionicons name="checkmark" size={iconSize.xs} color={colors.primaryInk} /> : null}
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

const createStyles = (colors: ThemeColors) => {
  const surface = {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.card,
  };
  return StyleSheet.create({
    wrap: { gap: spacing.sm },
    flex: { flex: 1 },
    card: { ...surface, padding: spacing.md },
    list: { ...surface, paddingHorizontal: spacing.md },
    sums: { flexDirection: 'row-reverse' },
    sum: { flex: 1, alignItems: 'center', paddingVertical: spacing.xs, paddingHorizontal: spacing.xs },
    sumBorder: { borderRightWidth: 1, borderRightColor: colors.border },
    budgetSums: { marginTop: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border },
    sumLabel: { color: colors.textMuted, fontSize: fontSize.small },
    sumValue: { color: colors.text, fontSize: fontSize.title, fontWeight: '700', textAlign: 'center', marginTop: 2 },
    sumOver: { color: colors.redDark },
    budgetField: { marginTop: spacing.md, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border },
    donutRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.lg, marginTop: spacing.md },
    legend: { flex: 1, gap: spacing.sm },
    legendRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
    legendDot: { width: 10, height: 10, borderRadius: 5 },
    legendLabel: { flex: 1, color: colors.text, fontSize: fontSize.body, textAlign: 'right' },
    legendValue: { color: colors.textMuted, fontSize: fontSize.body, fontWeight: '700' },
    donutValue: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'center' },
    donutLabel: { color: colors.textMuted, fontSize: fontSize.tiny, textAlign: 'center' },
    currencyRow: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: 48,
      marginTop: spacing.md,
      paddingTop: spacing.xs,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    currencyLabel: { flex: 1, color: colors.text, fontSize: fontSize.body, textAlign: 'right' },
    currencyValue: { flexShrink: 1, color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
    currencyUnset: { color: colors.primaryInk },
    currencyButton: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: 48,
      paddingHorizontal: spacing.md,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    currencyButtonText: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
    editTotal: { flexDirection: 'row-reverse', alignItems: 'center', alignSelf: 'flex-end', gap: spacing.xs, minHeight: 44, marginTop: spacing.xs },
    editTotalText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
    inputRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs },
    input: {
      minHeight: 48,
      minWidth: 0,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceAlt,
      color: colors.text,
      fontSize: fontSize.subtitle,
    },
    amountInput: { width: 96 },
    smallButton: { minHeight: 48, paddingHorizontal: spacing.lg, alignItems: 'center', justifyContent: 'center', borderRadius: radius.button, backgroundColor: colors.primary },
    smallButtonText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
    heading: { color: colors.text, fontSize: fontSize.title, fontWeight: '700', textAlign: 'right', marginTop: spacing.md },
    row: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md, minHeight: 60, paddingVertical: spacing.sm },
    rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
    rowTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '600', textAlign: 'right' },
    rowSub: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
    rowAmount: { fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right', marginTop: 2 },
    former: { backgroundColor: colors.surfaceAlt },
    familyNote: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right' },
    settle: { minHeight: 40, justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.tag, backgroundColor: colors.primarySoft },
    settleText: { color: colors.textOnSoft, fontSize: fontSize.body, fontWeight: '700' },
    categoryIcon: { width: 40, height: 40, borderRadius: radius.button, alignItems: 'center', justifyContent: 'center' },
    amount: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
    removeButton: { width: 28, height: 32, alignItems: 'center', justifyContent: 'center' },
    empty: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'center', paddingVertical: spacing.lg },
    openAdd: {
      ...surface,
      borderRadius: radius.button,
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      minHeight: 48,
      marginTop: spacing.xs,
    },
    openAddText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
    form: { gap: spacing.sm, marginTop: spacing.xs },
    formLabel: { color: colors.text, fontSize: fontSize.body, fontWeight: '600', textAlign: 'right', marginTop: spacing.xs },
    chips: { flexDirection: 'row-reverse', gap: spacing.sm },
    chip: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: 40,
      paddingHorizontal: spacing.md,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceAlt,
    },
    chipActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
    chipText: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
    chipTextActive: { color: colors.primaryInk },
    save: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.button, backgroundColor: colors.primary },
    saveText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
    disabled: { opacity: 0.5 },
    cancel: { minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg },
    cancelText: { color: colors.textMuted, fontSize: fontSize.body, fontWeight: '600' },
  });
};
