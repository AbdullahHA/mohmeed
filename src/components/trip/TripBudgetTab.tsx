import React, { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from '../Text';
import DonutChart from '../DonutChart';
import PersonAvatar from '../PersonAvatar';
import ExpenseSheet from './ExpenseSheet';
import TripCurrencySheet from './TripCurrencySheet';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { useAppState } from '../../context/AppState';
import { useAuth } from '../../context/AuthContext';
import { useRegion } from '../../context/RegionContext';
import { Alert } from '../../lib/alert';
import { parseNumber } from '../../lib/parseNumber';
import { formatTripDate, toIsoDate } from '../../lib/tripDates';
import { formatAmount, openBalances, ownShare, tripCurrency } from '../../lib/tripExpenses';
import { BUDGET_CATEGORY_LABELS, type BudgetCategory, type BudgetItem, type Trip, type TripSettlement } from '../../types';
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

/** The day an expense was paid, or the day it was written down. */
const dayOf = (item: BudgetItem) => item.spentOn ?? (item.createdAt ? toIsoDate(new Date(item.createdAt)) : null);

/** Newest first. Those from before expenses had a date come last, as they were. */
function newestFirst(items: BudgetItem[]): BudgetItem[] {
  const key = (item: BudgetItem) => `${dayOf(item) ?? ''}|${item.createdAt ? new Date(item.createdAt).toISOString() : ''}`;
  return items
    .map((item, index) => ({ item, index, key: key(item) }))
    .sort((a, b) => (a.key === b.key ? b.index - a.index : a.key < b.key ? 1 : -1))
    .map(({ item }) => item);
}

type Props = {
  trip: Trip;
  canEdit: boolean;
  isOwner: boolean;
  personOf: (id: string) => TripMember | undefined;
  nameOf: (id: string) => string;
  isFormer: (id: string) => boolean;
};

/** What the trip cost, each person's part of it, and who still pays whom. */
export default function TripBudgetTab({ trip, canEdit, isOwner, personOf, nameOf, isFormer }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { profile } = useAuth();
  const { currency: phoneCurrency } = useRegion();
  const currency = tripCurrency(trip, phoneCurrency);
  const {
    updateTripBudget,
    addSettlement,
    refreshTrip,
    removeSettlement,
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

  const canSettle = trip.settlements !== undefined;
  /** What is being saved: a person's or a settlement's id, or 'total'. */
  const [busy, setBusy] = useState<string | null>(null);
  const [choosingCurrency, setChoosingCurrency] = useState(false);
  const [totalText, setTotalText] = useState<string | null>(null);
  /** The expense in the sheet, or a new one. */
  const [editing, setEditing] = useState<BudgetItem | 'new' | null>(null);

  const saveTotal = async () => {
    const total = totalText?.trim() ? parseNumber(totalText) : 0;
    if (total === null) {
      Alert.alert('المبلغ مو واضح', 'اكتب الميزانية بالأرقام.');
      return;
    }
    setBusy('total');
    const { error } = await updateTripBudget(trip.id, total);
    setBusy(null);
    if (error) Alert.alert('ما انحفظت الميزانية', 'تأكد من الاتصال وحاول مرة ثانية.');
    else setTotalText(null);
  };

  const confirmPaid = (personId: string, net: number) => {
    const amount = Math.abs(net);
    const name = nameOf(personId);
    Alert.alert('تم السداد؟', net > 0 ? `${name}: استلمت منه ${money(amount)}.` : `${name}: سلّمته ${money(amount)}.`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'تم السداد',
        onPress: async () => {
          setBusy(personId);
          // Someone may have added an expense or marked it since this page opened.
          const latest = await refreshTrip(trip.id);
          const left = (from: Trip) => openBalances(from, meId).find((b) => b.personId === personId)?.net ?? 0;
          const showLeft = (now: number) =>
            Alert.alert(
              'تغيّر الحساب بينكم',
              now === 0
                ? `ما بقى شي بينك وبين ${name}.`
                : now > 0
                  ? `الحين لك عند ${name} ${money(now)}. راجعه وسجّل السداد مرة ثانية.`
                  : `الحين عليك إلى ${name} ${money(-now)}. راجعه وسجّل السداد مرة ثانية.`
            );
          if (latest && Math.abs(left(latest) - net) >= 0.01) {
            setBusy(null);
            showLeft(left(latest));
            return;
          }
          const result = latest
            ? await addSettlement(trip.id, net > 0 ? { fromId: personId, toId: meId, amount } : { fromId: meId, toId: personId, amount })
            : 'failed';
          const after = result === 'changed' ? await refreshTrip(trip.id) : null;
          setBusy(null);
          if (after) showLeft(left(after));
          else if (result !== 'saved') Alert.alert('ما انحفظ السداد', 'تأكد من الاتصال وحاول مرة ثانية.');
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
          setBusy(settlement.id);
          const removed = await removeSettlement(trip.id, settlement.id);
          setBusy(null);
          if (!removed) {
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
                <LegendRow key={key} color={CATEGORY_COLORS[key]} label={BUDGET_CATEGORY_LABELS[key]} value={money(total)} />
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
                  <Text style={styles.donutLabel} maxFontSizeMultiplier={1.2}>من الميزانية</Text>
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
              <TouchableOpacity
                style={styles.smallButton}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="حفظ"
                accessibilityState={{ disabled: !!busy, busy: busy === 'total' }}
                disabled={!!busy}
                onPress={saveTotal}
              >
                {busy === 'total' ? <ActivityIndicator size="small" color={colors.textOnPrimary} /> : <Text style={styles.smallButtonText}>حفظ</Text>}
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
                <PersonAvatar avatarUrl={personOf(personId)?.avatarUrl} name={nameOf(personId)} size={40} style={isFormer(personId) && styles.former} />
                <View style={styles.flex}>
                  <Text style={styles.rowTitle}>{net > 0 ? `لك عند ${nameOf(personId)}` : `عليك إلى ${nameOf(personId)}`}</Text>
                  <Text style={[styles.rowAmount, { color: net > 0 ? colors.successDark : colors.accentDark }]}>{money(Math.abs(net))}</Text>
                </View>
                {canSettle ? (
                  <TouchableOpacity
                    style={styles.settle}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="تم السداد"
                    accessibilityState={{ disabled: !!busy, busy: busy === personId }}
                    disabled={!!busy}
                    onPress={() => confirmPaid(personId, net)}
                  >
                    {/* The words keep the button's size under the circle. */}
                    <Text style={[styles.settleText, busy === personId && styles.hidden]}>تم السداد</Text>
                    {busy === personId ? <ActivityIndicator style={StyleSheet.absoluteFill} size="small" color={colors.textOnSoft} /> : null}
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
                  accessibilityState={{ disabled: !!busy, busy: busy === settlement.id }}
                  disabled={!!busy}
                  onPress={() => confirmUndoPaid(settlement)}
                >
                  <PersonAvatar avatarUrl={personOf(otherId)?.avatarUrl} name={nameOf(otherId)} size={40} style={isFormer(otherId) && styles.former} />
                  <View style={styles.flex}>
                    <Text style={styles.rowTitle}>{nameOf(otherId)}</Text>
                    <Text style={styles.rowSub}>{settlement.fromId === meId ? 'سددت له' : 'سدد لك'} {money(settlement.amount)}</Text>
                  </View>
                  {busy === settlement.id ? (
                    <ActivityIndicator color={colors.primaryInk} />
                  ) : (
                    <Ionicons name="checkmark-circle" size={iconSize.lg} color={colors.success} />
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </>
      ) : null}
      {familyCounted ? <Text style={styles.familyNote}>{FAMILY_SHARE_NOTE}</Text> : null}

      <Text style={styles.heading}>المصاريف{trip.budgetItems.length > 0 ? ` (${trip.budgetItems.length})` : ''}</Text>
      {canEdit ? (
        <TouchableOpacity style={styles.openAdd} activeOpacity={0.8} accessibilityRole="button" onPress={() => setEditing('new')}>
          <Ionicons name="add" size={iconSize.md} color={colors.primaryInk} />
          <Text style={styles.openAddText}>أضف مصروف</Text>
        </TouchableOpacity>
      ) : null}
      {trip.budgetItems.length === 0 ? (
        <View style={styles.list}>
          <Text style={styles.empty}>ما فيه مصاريف للحين</Text>
        </View>
      ) : (
        <View style={styles.list}>
          {newestFirst(trip.budgetItems).map((item, index) => {
            const day = dayOf(item);
            return (
              <TouchableOpacity
                key={item.id}
                style={[styles.row, index > 0 && styles.rowBorder]}
                activeOpacity={0.7}
                disabled={!canEdit}
                accessibilityRole={canEdit ? 'button' : 'text'}
                accessibilityHint={canEdit ? 'تعديل المصروف' : undefined}
                onPress={() => setEditing(item)}
              >
                <View style={[styles.categoryIcon, { backgroundColor: `${CATEGORY_COLORS[item.category]}22` }]}>
                  <Ionicons name={CATEGORY_ICONS[item.category]} size={iconSize.md} color={CATEGORY_COLORS[item.category]} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.rowTitle}>{item.label}</Text>
                  <Text style={styles.rowSub}>
                    {item.paidBy === meId ? 'دفعته أنت' : item.paidBy ? `دفعه ${nameOf(item.paidBy)}` : BUDGET_CATEGORY_LABELS[item.category]}
                    {shared && item.splitBetween.length > 1 ? `، على ${item.splitBetween.length}` : ''}
                    {day ? ` · ${formatTripDate(day)}` : ''}
                  </Text>
                </View>
                <Text style={styles.amount}>{money(item.amount)}</Text>
                {canEdit ? <Ionicons name="chevron-back" size={iconSize.sm} color={colors.textFaint} /> : null}
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {editing ? (
        <ExpenseSheet trip={trip} item={editing === 'new' ? undefined : editing} nameOf={nameOf} onClose={() => setEditing(null)} />
      ) : null}
      {isOwner && choosingCurrency ? <TripCurrencySheet trip={trip} onClose={() => setChoosingCurrency(false)} /> : null}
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
    settle: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.tag, backgroundColor: colors.primarySoft },
    hidden: { opacity: 0 },
    settleText: { color: colors.textOnSoft, fontSize: fontSize.body, fontWeight: '700' },
    categoryIcon: { width: 40, height: 40, borderRadius: radius.button, alignItems: 'center', justifyContent: 'center' },
    amount: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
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
    formLabel: { color: colors.text, fontSize: fontSize.body, fontWeight: '600', textAlign: 'right', marginTop: spacing.xs },
  });
};
