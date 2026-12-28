import React, { useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StyleSheet, View } from 'react-native';
import Text from '../Text';
import BottomSheet from '../BottomSheet';
import DangerButton from '../DangerButton';
import { ChipRow, DateField, FieldLabel, FormChip, FormInput, SaveButton } from '../FormParts';
import { fontSize, spacing } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { useAppState, type EditResult, type NewBudgetItem } from '../../context/AppState';
import { useAuth } from '../../context/AuthContext';
import { useRegion } from '../../context/RegionContext';
import { Alert } from '../../lib/alert';
import { countOf, SHARES } from '../../lib/arabicCount';
import { parseNumber } from '../../lib/parseNumber';
import { toIsoDate } from '../../lib/tripDates';
import { formatAmount, tripCurrency } from '../../lib/tripExpenses';
import { BUDGET_CATEGORY_LABELS, type BudgetCategory, type BudgetItem, type Trip } from '../../types';

const CATEGORIES: BudgetCategory[] = ['food', 'hotels', 'transport', 'activities', 'other'];
const LAST_CATEGORY_KEY = 'yalla-nsafer:last-expense-category';

/** The same people with the same number of shares, in any order. */
const sameSplit = (a: string[], b: string[]) => [...a].sort().join() === [...b].sort().join();

/** Only what differs from the expense as it was when the sheet opened. */
const changesTo = (item: BudgetItem, values: NewBudgetItem): Partial<NewBudgetItem> => ({
  ...(values.label !== item.label.trim() ? { label: values.label } : null),
  ...(values.amount !== item.amount ? { amount: values.amount } : null),
  ...(values.category !== item.category ? { category: values.category } : null),
  ...(values.spentOn !== (item.spentOn ?? null) ? { spentOn: values.spentOn } : null),
  ...(values.paidBy !== item.paidBy ? { paidBy: values.paidBy } : null),
  ...(!sameSplit(values.splitBetween, item.splitBetween) ? { splitBetween: values.splitBetween } : null),
});

type Props = {
  trip: Trip;
  /** The expense being changed; none when adding. */
  item?: BudgetItem;
  /** Says which trip it goes to, where the page around it doesn't. */
  nameTrip?: boolean;
  nameOf: (id: string) => string;
  onClose: () => void;
  onSaved?: (item: NewBudgetItem) => void;
};

/** One expense: what, how much, when, who paid and who shares it. */
export default function ExpenseSheet({ trip, item, nameTrip, nameOf, onClose, onSaved }: Props) {
  const { colors } = useTheme();
  const { profile } = useAuth();
  const { currency: phoneCurrency } = useRegion();
  const currency = tripCurrency(trip, phoneCurrency);
  const { addBudgetItem, updateBudgetItem, removeBudgetItem } = useAppState();
  const people = trip.people ?? [];

  const [label, setLabel] = useState(item?.label ?? '');
  const [amountText, setAmountText] = useState(item ? String(item.amount) : '');
  const [category, setCategory] = useState<BudgetCategory>(item?.category ?? 'food');
  const [spentOn, setSpentOn] = useState<string | null>(item ? item.spentOn ?? null : toIsoDate(new Date()));
  const [paidBy, setPaidBy] = useState<string | null>(item ? item.paidBy : profile?.id ?? null);
  // People without an account count only when picked.
  const [sharers, setSharers] = useState<string[]>(item ? item.splitBetween : trip.memberIds);
  const [saving, setSaving] = useState(false);

  // A new expense starts on the last category used, unless one was tapped already.
  const picked = useRef(!!item);
  useEffect(() => {
    if (picked.current) return;
    AsyncStorage.getItem(LAST_CATEGORY_KEY)
      .then((last) => {
        if (!picked.current && CATEGORIES.includes(last as BudgetCategory)) setCategory(last as BudgetCategory);
      })
      .catch(() => {});
  }, []);

  // Someone who left the trip stays in the expenses they were part of.
  const withKept = (ids: string[], kept: (string | null | undefined)[]) => [...new Set([...ids, ...kept.filter((id): id is string => !!id)])];
  const payers = withKept([...trip.memberIds, ...people.filter((p) => p.kind !== 'child').map((p) => p.id)], [item?.paidBy]);
  const everyone = withKept([...trip.memberIds, ...people.map((p) => p.id)], item?.splitBetween ?? []);
  /** Someone answers for more than one share when a family member they added left the trip. */
  const sharesOf = (id: string) => item?.splitBetween.filter((other) => other === id).length || 1;
  const familyIds = people.filter((p) => p.source === 'family').map((p) => p.id);
  const amount = parseNumber(amountText);

  const save = async () => {
    if (!label.trim() || amount === null || amount <= 0) {
      Alert.alert('ناقص', 'اكتب وش المصروف وكم مبلغه.');
      return;
    }
    if (sharers.length === 0) {
      Alert.alert('ناقص', 'اختر على مين ينقسم المبلغ.');
      return;
    }
    const values: NewBudgetItem = { label: label.trim(), amount, category, spentOn, paidBy, splitBetween: sharers };
    const change = item ? changesTo(item, values) : null;
    if (change && Object.keys(change).length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    const { error, gone }: EditResult =
      item && change
        ? await updateBudgetItem(trip.id, item.id, change)
        : { error: (await addBudgetItem(trip.id, values)) ? null : 'تأكد من الاتصال وحاول مرة ثانية.' };
    setSaving(false);
    if (error) {
      Alert.alert(item ? 'ما انحفظ التعديل' : 'ما انحفظ المصروف', error, gone ? [{ text: 'موافق', onPress: onClose }] : undefined);
      return;
    }
    AsyncStorage.setItem(LAST_CATEGORY_KEY, category).catch(() => {});
    onClose();
    onSaved?.(values);
  };

  const confirmRemove = () => {
    if (!item) return;
    Alert.alert('حذف المصروف؟', `بيُحذف «${item.label}» من الميزانية عند الكل.`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حذف',
        style: 'destructive',
        onPress: () => {
          onClose();
          removeBudgetItem(trip.id, item.id);
        },
      },
    ]);
  };

  const note = [styles.note, { color: colors.textMuted }];
  return (
    <BottomSheet title={item ? 'تعديل المصروف' : 'مصروف جديد'} subtitle={nameTrip ? `في «${trip.title}»` : undefined} onClose={onClose}>
      <View style={styles.row}>
        <View style={[styles.column, styles.wide]}>
          <FieldLabel>وش كان؟</FieldLabel>
          <FormInput
            accessibilityLabel="وش كان؟"
            placeholder="مثال: عشاء أول ليلة"
            value={label}
            onChangeText={setLabel}
            maxLength={80}
            autoFocus={!item}
          />
        </View>
        <View style={styles.column}>
          <FieldLabel>{`المبلغ (${currency.symbol})`}</FieldLabel>
          <FormInput accessibilityLabel="المبلغ" placeholder="0" value={amountText} onChangeText={setAmountText} keyboardType="numeric" />
        </View>
      </View>

      <FieldLabel>على وش؟</FieldLabel>
      <ChipRow>
        {CATEGORIES.map((key) => (
          <FormChip
            key={key}
            label={BUDGET_CATEGORY_LABELS[key]}
            active={category === key}
            onPress={() => {
              picked.current = true;
              setCategory(key);
            }}
          />
        ))}
      </ChipRow>

      <FieldLabel>متى؟</FieldLabel>
      <DateField label="متى؟" value={spentOn} onChange={setSpentOn} />

      {everyone.length > 1 ? (
        <>
          <FieldLabel>مين دفع؟</FieldLabel>
          <ChipRow>
            {payers.map((id) => (
              <FormChip key={id} label={nameOf(id)} active={paidBy === id} onPress={() => setPaidBy(id)} />
            ))}
          </ChipRow>
          <FieldLabel>على مين ينقسم؟</FieldLabel>
          <ChipRow>
            {everyone.map((id) => (
              <FormChip
                key={id}
                label={sharesOf(id) > 1 ? `${nameOf(id)} (${countOf(sharesOf(id), SHARES)})` : nameOf(id)}
                active={sharers.includes(id)}
                checkable
                onPress={() =>
                  setSharers((prev) =>
                    prev.includes(id) ? prev.filter((other) => other !== id) : [...prev, ...Array<string>(sharesOf(id)).fill(id)]
                  )
                }
              />
            ))}
          </ChipRow>
          {amount && sharers.length > 1 ? (
            <Text style={note}>{new Set(sharers).size < sharers.length ? 'النصيب الواحد' : 'نصيب كل واحد'} {formatAmount(amount / sharers.length)} {currency.symbol}</Text>
          ) : null}
          {sharers.some((id) => familyIds.includes(id)) ? <Text style={note}>نصيب العائلة اللي بدون حساب ينحسب على اللي أضافهم.</Text> : null}
        </>
      ) : null}

      <SaveButton label={item ? 'حفظ' : 'أضف المصروف'} saving={saving} onPress={save} />
      {item ? <DangerButton label="حذف المصروف" icon="trash-outline" disabled={saving} onPress={confirmRemove} /> : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row-reverse', gap: spacing.md },
  column: { flex: 1, gap: spacing.sm },
  wide: { flex: 1.6 },
  note: { fontSize: fontSize.body, textAlign: 'right' },
});
