// src/screens/CollectScreen.tsx
import React, { useState, useCallback } from 'react';
import {
  View, Text, TextInput, FlatList, TouchableOpacity, StyleSheet,
  Modal, ScrollView, ActivityIndicator, KeyboardAvoidingView,
  Platform, Alert, Keyboard,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { colors } from '../theme/colors';

type Store = { id: string; name: string; route: string; store_code: string; pendingBalance: number; };
type Bill  = { id: string; bill_no: string; balance: number; total_amount: number; bill_date: string; };

export default function CollectScreen() {
  const [stores,       setStores]       = useState<Store[]>([]);
  const [filtered,     setFiltered]     = useState<Store[]>([]);
  const [routes,       setRoutes]       = useState<string[]>([]);
  const [activeRoute,  setActiveRoute]  = useState('All');
  const [search,       setSearch]       = useState('');
  const [loading,      setLoading]      = useState(true);
  const [modalStore,   setModalStore]   = useState<Store | null>(null);
  const [storeBills,   setStoreBills]   = useState<Bill[]>([]);
  const [billsLoading, setBillsLoading] = useState(false);
  const [selectedBill, setSelectedBill] = useState<Bill | null>(null);
  const [amount,       setAmount]       = useState('');
  const [colDate,      setColDate]      = useState(() => {
    const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
    return ist.toISOString().split('T')[0];
  });
  const [saving,       setSaving]       = useState(false);
  const [userId,       setUserId]       = useState('');
  const [cashLocked,   setCashLocked]   = useState(false);
  const [discount,     setDiscount]     = useState('');
  const insets = useSafeAreaInsets();

  // IST date helper — avoids wrong date when UTC != IST date
  const getISTDate = () => {
    const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
    return ist.toISOString().split('T')[0];
  };

  const load = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) setUserId(user.id);

    const [storesRes, billsRes] = await Promise.all([
      supabase.from('stores').select('id,name,route,store_code').eq('is_active', true).order('name'),
      supabase.from('bills').select('store_id,balance').neq('status', 'paid'),
    ]);

    const pendBills = billsRes.data || [];
    const storeList: Store[] = (storesRes.data || []).map((st: any) => ({
      ...st,
      pendingBalance: pendBills
        .filter((b: any) => b.store_id === st.id)
        .reduce((s: number, b: any) => s + (b.balance || 0), 0),
    }));

    storeList.sort((a, b) => {
      if (b.pendingBalance !== a.pendingBalance) return b.pendingBalance - a.pendingBalance;
      return a.name.localeCompare(b.name);
    });

    setStores(storeList);
    const uniqueRoutes = [...new Set(storeList.map((s) => s.route).filter(Boolean))] as string[];
    setRoutes(uniqueRoutes);
    applyFilter(storeList, search, activeRoute);
    setLoading(false);
  };

  useFocusEffect(useCallback(() => {
    setLoading(true);
    const init = async () => {
      const submitted = await AsyncStorage.getItem('cash_submitted_date');
      const today = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().split('T')[0];
      setCashLocked(submitted === today);
      await load();
    };
    init();
  }, []));

  const applyFilter = (list: Store[], q: string, route: string) => {
    let r = list;
    if (route !== 'All') r = r.filter(s => s.route === route);
    if (q) r = r.filter(s =>
      s.name.toLowerCase().includes(q.toLowerCase()) ||
      (s.store_code || '').toLowerCase().includes(q.toLowerCase())
    );
    setFiltered(r);
  };

  const onSearch = (q: string) => { setSearch(q); applyFilter(stores, q, activeRoute); };
  const onRoute  = (r: string) => { setActiveRoute(r); applyFilter(stores, search, r); };

  const openCollect = async (store: Store) => {
    setModalStore(store);
    setAmount('');
    setDiscount('');
    setSelectedBill(null);
    setStoreBills([]);
    setColDate(getISTDate());

    // Load pending bills for this store
    setBillsLoading(true);
    const { data } = await supabase
      .from('bills')
      .select('id,bill_no,balance,total_amount,bill_date')
      .eq('store_id', store.id)
      .neq('status', 'paid')
      .order('bill_date', { ascending: true });

    const bills = data || [];
    setStoreBills(bills);
    // Auto-select if only one bill
    if (bills.length === 1) setSelectedBill(bills[0]);
    setBillsLoading(false);
  };

  const handleCollect = async () => {
    if (!amount || !modalStore) return;
    if (!selectedBill) { Alert.alert('Select Bill', 'Please select which bill you are collecting for'); return; }
    const amt = parseFloat(amount);
    if (isNaN(amt) || amt <= 0) { Alert.alert('Error', 'Enter a valid amount'); return; }
    if (amt > selectedBill.balance) {
      Alert.alert('❌ Amount Too High', `You entered ₹${amt.toLocaleString('en-IN')} but bill balance is only ₹${selectedBill.balance.toLocaleString('en-IN')}.\n\nPlease enter ₹${selectedBill.balance.toLocaleString('en-IN')} or less.`);
      return;
    }
    doSave(amt);
  };

  const doSave = async (amt: number) => {
    if (!modalStore || !selectedBill) return;
    Keyboard.dismiss();
    setSaving(true);
    const disc = parseFloat(discount) || 0;
    const { error } = await supabase.from('collections').insert({
      store_id:         modalStore.id,
      bill_id:          selectedBill.id,
      employee_id:      userId,
      amount_collected: amt,
      discount:         disc,
      collected_at:     new Date().toISOString(),
    });
    if (error) { Alert.alert('Error', error.message); setSaving(false); return; }
    setModalStore(null); setAmount(''); setDiscount(''); setSaving(false);
    Alert.alert('✅ Collected', `₹${amt.toLocaleString('en-IN')} collected from ${modalStore.name}\nBill: ${selectedBill.bill_no}${disc > 0 ? `\nDiscount: ₹${disc.toLocaleString('en-IN')}\nNet Cash: ₹${(amt - disc).toLocaleString('en-IN')}` : ''}`);
    load();
  };

  const fmtINR  = (n: number) => '₹' + n.toLocaleString('en-IN');
  const fmtDate = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

  const renderStore = ({ item }: { item: Store }) => (
    <View style={s.storeCard}>
      <View style={s.storeInfo}>
        <Text style={s.storeName}>{item.name}</Text>
        <View style={s.storeRow}>
          {item.store_code ? <Text style={s.code}>{item.store_code}</Text> : null}
          {item.route ? (
            <View style={s.routeChip}><Text style={s.routeText}>{item.route}</Text></View>
          ) : null}
        </View>
        {item.pendingBalance > 0
          ? <Text style={s.pending}>Pending: {fmtINR(item.pendingBalance)}</Text>
          : <Text style={s.cleared}>All Cleared ✓</Text>}
      </View>
      <TouchableOpacity
        style={[s.collectBtn, cashLocked && { opacity: 0.4 }]}
        onPress={() => !cashLocked && openCollect(item)}
        disabled={cashLocked}
      >
        <Text style={s.collectBtnText}>{cashLocked ? '🔒' : 'Collect'}</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <View style={s.root}>
      <View style={s.searchWrap}>
        <Text style={s.searchIcon}>🔍</Text>
        <TextInput
          style={s.searchInput}
          placeholder="Search store name or code..."
          placeholderTextColor={colors.textDim}
          value={search}
          onChangeText={onSearch}
        />
      </View>

      {/* Route filter chips */}
      <View style={s.routeScroll}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.routeRow}>
          {['All', ...routes].map(r => (
            <TouchableOpacity
              key={r}
              style={[s.routeChipBtn, activeRoute === r && s.routeChipActive]}
              onPress={() => onRoute(r)}
            >
              <Text style={[s.routeChipBtnText, activeRoute === r && s.routeChipBtnActiveText]}>{r}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {cashLocked && (
        <View style={s.lockedBanner}>
          <Text style={s.lockedIcon}>🔒</Text>
          <View>
            <Text style={s.lockedTitle}>Cash Submitted for Today</Text>
            <Text style={s.lockedSub}>Collections locked until midnight</Text>
          </View>
        </View>
      )}

      {loading
        ? <View style={s.center}><ActivityIndicator color={colors.accent} /></View>
        : <FlatList
            data={filtered}
            keyExtractor={i => i.id}
            renderItem={renderStore}
            contentContainerStyle={{ padding: 16, paddingTop: 4, paddingBottom: 24 }}
          />}

      {/* Collect Modal */}
      <Modal visible={!!modalStore} animationType="slide" transparent onRequestClose={() => setModalStore(null)}>
        <KeyboardAvoidingView
          style={s.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={0}
        >
          <TouchableOpacity style={s.modalDismiss} onPress={() => setModalStore(null)} activeOpacity={1} />
          <View style={s.modalCard}>
            <View style={s.modalHandle} />
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <Text style={s.modalTitle}>{modalStore?.name}</Text>
              {(modalStore?.pendingBalance || 0) > 0
                ? <Text style={s.modalBalance}>Total Pending: {fmtINR(modalStore?.pendingBalance || 0)}</Text>
                : <Text style={s.modalCleared}>No pending balance</Text>}

              {/* Bill selector */}
              <Text style={s.label}>SELECT BILL *</Text>
              {billsLoading
                ? <ActivityIndicator color={colors.accent} style={{ marginBottom: 16 }} />
                : storeBills.length === 0
                  ? <Text style={s.noBills}>No pending bills for this store</Text>
                  : storeBills.map(b => (
                    <TouchableOpacity
                      key={b.id}
                      style={[s.billPick, selectedBill?.id === b.id && s.billPickActive]}
                      onPress={() => setSelectedBill(b)}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[s.billPickNo, selectedBill?.id === b.id && { color: '#fff' }]}>{b.bill_no}</Text>
                        <Text style={[s.billPickDate, selectedBill?.id === b.id && { color: 'rgba(255,255,255,0.7)' }]}>{fmtDate(b.bill_date)}</Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={[s.billPickBal, selectedBill?.id === b.id && { color: '#fff' }]}>Balance: {fmtINR(b.balance)}</Text>
                        <Text style={[s.billPickTotal, selectedBill?.id === b.id && { color: 'rgba(255,255,255,0.7)' }]}>Total: {fmtINR(b.total_amount)}</Text>
                      </View>
                    </TouchableOpacity>
                  ))
              }

              <Text style={s.label}>AMOUNT COLLECTED</Text>
              <View style={s.amtRow}>
                <Text style={s.rupeeSign}>₹</Text>
                <TextInput
                  style={s.amtInput}
                  placeholder="0.00"
                  placeholderTextColor={colors.textDim}
                  value={amount}
                  onChangeText={setAmount}
                  keyboardType="decimal-pad"
                  returnKeyType="done"
                  onSubmitEditing={Keyboard.dismiss}
                />
              </View>

              <Text style={s.label}>DISCOUNT (optional)</Text>
              <View style={s.amtRow}>
                <Text style={s.rupeeSign}>₹</Text>
                <TextInput
                  style={s.amtInput}
                  placeholder="0.00"
                  placeholderTextColor={colors.textDim}
                  value={discount}
                  onChangeText={setDiscount}
                  keyboardType="decimal-pad"
                  returnKeyType="done"
                  onSubmitEditing={Keyboard.dismiss}
                />
              </View>
              {(parseFloat(discount) > 0 && parseFloat(amount) > 0) && (
                <View style={{ backgroundColor: colors.successSoft, borderRadius: 10, padding: 10, marginBottom: 8, flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={{ color: colors.success, fontSize: 12 }}>Net Cash</Text>
                  <Text style={{ color: colors.success, fontWeight: '800', fontSize: 14 }}>₹{(parseFloat(amount) - parseFloat(discount)).toLocaleString('en-IN')}</Text>
                </View>
              )}

              <Text style={s.label}>DATE</Text>
              <TextInput
                style={s.dateInput}
                value={colDate}
                onChangeText={setColDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.textDim}
              />

              <View style={s.modalBtns}>
                <TouchableOpacity style={s.cancelBtn} onPress={() => setModalStore(null)}>
                  <Text style={s.cancelBtnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[s.saveBtn, (saving || !selectedBill) && { opacity: 0.6 }]}
                  onPress={handleCollect}
                  disabled={saving || !selectedBill}
                >
                  {saving
                    ? <ActivityIndicator color="#fff" />
                    : <Text style={s.saveBtnText}>Save Collection</Text>}
                </TouchableOpacity>
              </View>
              <View style={{ height: insets.bottom + 20 }} />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  root:               { flex: 1, backgroundColor: colors.bg },
  center:             { flex: 1, alignItems: 'center', justifyContent: 'center' },

  searchWrap:         { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginTop: 14, marginBottom: 8, backgroundColor: colors.bgInput, borderRadius: 14, paddingHorizontal: 14, height: 48, borderWidth: 1, borderColor: colors.border },
  searchIcon:         { fontSize: 16, marginRight: 8 },
  searchInput:        { flex: 1, color: colors.text, fontSize: 14 },

  // ✅ Fixed: wrap in View with fixed height to guarantee chips are never clipped
  routeScroll:        { height: 46, marginBottom: 10 },
  routeRow:           { paddingHorizontal: 16, paddingVertical: 6, gap: 8, flexDirection: 'row', alignItems: 'center' },
  routeChipBtn:       { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border },
  routeChipActive:    { backgroundColor: colors.accent, borderColor: colors.accent },
  routeChipBtnText:   { fontSize: 12, color: colors.textMuted, fontWeight: '600' },
  routeChipBtnActiveText: { color: '#fff' },

  storeCard:          { backgroundColor: colors.bgCard, borderRadius: 16, padding: 16, marginBottom: 10, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.border },
  storeInfo:          { flex: 1 },
  storeName:          { fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 4 },
  storeRow:           { flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 4 },
  code:               { fontSize: 11, color: colors.accent, fontFamily: 'monospace' },
  routeChip:          { backgroundColor: colors.bgHover, borderRadius: 20, paddingHorizontal: 8, paddingVertical: 2 },
  routeText:          { fontSize: 10, color: colors.textMuted },
  pending:            { fontSize: 12, color: colors.warning, fontWeight: '700' },
  cleared:            { fontSize: 12, color: colors.success },
  collectBtn:         { backgroundColor: colors.accent, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10 },
  collectBtnText:     { color: '#fff', fontWeight: '700', fontSize: 13 },

  // Modal
  modalOverlay:       { flex: 1, justifyContent: 'flex-end' },
  modalDismiss:       { flex: 1, backgroundColor: colors.overlay },
  modalCard:          { backgroundColor: colors.bgCardHigh, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 24, paddingTop: 16, paddingBottom: 8, borderWidth: 1, borderColor: colors.border, maxHeight: '90%' },
  modalHandle:        { width: 40, height: 4, backgroundColor: colors.border, borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  modalTitle:         { fontSize: 20, fontWeight: '700', color: colors.text, marginBottom: 4 },
  modalBalance:       { fontSize: 14, color: colors.warning, fontWeight: '600', marginBottom: 16 },
  modalCleared:       { fontSize: 14, color: colors.success, marginBottom: 16 },
  label:              { fontSize: 10, fontWeight: '600', color: colors.textDim, letterSpacing: 1.2, marginBottom: 8, marginTop: 4 },
  noBills:            { color: colors.textMuted, fontSize: 13, marginBottom: 16, fontStyle: 'italic' },

  // Bill picker
  billPick:           { backgroundColor: colors.bgCard, borderRadius: 12, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center' },
  billPickActive:     { backgroundColor: colors.accent, borderColor: colors.accent },
  billPickNo:         { fontSize: 14, fontWeight: '700', color: colors.accent, fontFamily: 'monospace' },
  billPickDate:       { fontSize: 11, color: colors.textMuted },
  billPickBal:        { fontSize: 13, fontWeight: '700', color: colors.danger },
  billPickTotal:      { fontSize: 11, color: colors.textDim },

  amtRow:             { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bgInput, borderRadius: 12, borderWidth: 1, borderColor: colors.borderFocus, paddingHorizontal: 14, height: 56, marginBottom: 16 },
  rupeeSign:          { fontSize: 28, color: colors.accent, fontWeight: '700', marginRight: 8 },
  amtInput:           { flex: 1, color: colors.text, fontSize: 22, fontWeight: '700' },
  dateInput:          { backgroundColor: colors.bgInput, borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, height: 48, color: colors.text, fontSize: 15, marginBottom: 24 },
  modalBtns:          { flexDirection: 'row', gap: 12 },
  cancelBtn:          { flex: 1, borderRadius: 14, height: 50, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  cancelBtnText:      { color: colors.textMuted, fontWeight: '600' },
  saveBtn:            { flex: 2, backgroundColor: colors.accent, borderRadius: 14, height: 50, alignItems: 'center', justifyContent: 'center' },
  saveBtnText:        { color: '#fff', fontWeight: '700', fontSize: 15 },

  lockedBanner:       { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, marginBottom: 8, backgroundColor: colors.dangerSoft, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: colors.danger + '44' },
  lockedIcon:         { fontSize: 24 },
  lockedTitle:        { fontSize: 14, fontWeight: '700', color: colors.danger },
  lockedSub:          { fontSize: 12, color: colors.textMuted, marginTop: 2 },
});
