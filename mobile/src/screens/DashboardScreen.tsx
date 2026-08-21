// src/screens/DashboardScreen.tsx
import React, { useState, useCallback } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, RefreshControl, ActivityIndicator, TextInput } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from '../lib/supabase';
import { colors } from '../theme/colors';

type Store = { id: string; name: string; route: string; store_code: string; pendingBalance: number; lastCollection: string | null; };

export default function DashboardScreen({ navigation }: any) {
  const [profile,     setProfile]     = useState<any>(null);
  const [stores,      setStores]      = useState<Store[]>([]);
  const [stats,       setStats]       = useState({ stores: 0, pendingBills: 0, collectedToday: 0 });
  const [loading,     setLoading]     = useState(true);
  const [refreshing,  setRefreshing]  = useState(false);
  const [search,      setSearch]      = useState('');

  const load = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const [profRes, storesRes, billsRes, colRes] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', user.id).single(),
      supabase.from('stores').select('id,name,route,store_code').eq('is_active', true).order('name'),
      supabase.from('bills').select('store_id,balance,status').neq('status','paid'),
      supabase.from('collections').select('amount_collected,store_id,collected_at')
        .eq('employee_id', user.id)
        .gte('collected_at', new Date().toISOString().split('T')[0] + 'T00:00:00.000Z'),
    ]);

    setProfile(profRes.data);
    const pendBills = billsRes.data || [];
    const todayAmt  = (colRes.data || []).reduce((s: number, c: any) => s + c.amount_collected, 0);
    const storeList = (storesRes.data || []).map((st: any) => {
      const bal = pendBills.filter((b: any) => b.store_id === st.id).reduce((s: number, b: any) => s + (b.balance || 0), 0);
      const lastCol = (colRes.data || []).find((c: any) => c.store_id === st.id);
      return { ...st, pendingBalance: bal, lastCollection: lastCol?.collected_at || null };
    });
    setStores(storeList);
    setStats({ stores: storeList.length, pendingBills: pendBills.length, collectedToday: todayAmt });
    setLoading(false); setRefreshing(false);
  };

  useFocusEffect(useCallback(() => { setLoading(true); load(); }, []));

  const onRefresh = () => { setRefreshing(true); load(); };

  const greeting = () => {
    const h = new Date().getHours();
    if (h < 12) return 'Good Morning';
    if (h < 17) return 'Good Afternoon';
    return 'Good Evening';
  };

  const fmtINR = (n: number) => '₹' + n.toLocaleString('en-IN');

  if (loading) return <View style={s.center}><ActivityIndicator color={colors.accent} size="large" /></View>;

  const lq = search.toLowerCase();
  const visibleStores = search.trim()
    ? stores.filter(st =>
        st.name.toLowerCase().includes(lq) ||
        (st.store_code || '').toLowerCase().includes(lq) ||
        (st.route || '').toLowerCase().includes(lq)
      )
    : stores;

  return (
    <ScrollView style={s.root} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}>
      {/* Header */}
      <View style={s.header}>
        <View>
          <Text style={s.greeting}>{greeting()}, {profile?.name?.split(' ')[0]?.replace(/^./, (c: string) => c.toUpperCase())} 👋</Text>
          <Text style={s.date}>{new Date().toLocaleDateString('en-IN', { weekday:'long', day:'numeric', month:'long' })}</Text>
        </View>
        <TouchableOpacity style={s.avatarBtn} onPress={() => supabase.auth.signOut()}>
          <Text style={s.avatarText}>{profile?.name?.[0]?.toUpperCase()}</Text>
        </TouchableOpacity>
      </View>

      {/* Stat Cards */}
      <View style={s.statsRow}>
        <StatCard label="My Stores" value={String(stats.stores)} color={colors.accent} bg={colors.accentSoft} icon="🏪" />
        <StatCard label="Pending Bills" value={String(stats.pendingBills)} color={colors.danger} bg={colors.dangerSoft} icon="📋" />
        <StatCard label="Today" value={fmtINR(stats.collectedToday)} color={colors.success} bg={colors.successSoft} icon="💰" />
      </View>

      {/* Store List */}
      <View style={s.section}>
        <View style={s.searchWrap}>
          <Text style={s.searchIcon}>🔍</Text>
          <TextInput
            style={s.searchInput}
            placeholder="Search store, code, route..."
            placeholderTextColor={colors.textDim}
            value={search}
            onChangeText={setSearch}
          />
        </View>
        {visibleStores.length === 0
          ? <View style={s.emptyCard}><Text style={s.emptyText}>{search ? 'No stores match' : 'No stores assigned yet'}</Text></View>
          : visibleStores.map(store => (
            <TouchableOpacity key={store.id} style={s.storeCard} activeOpacity={0.75}
              onPress={() => navigation.navigate('Collect', { storeId: store.id, storeName: store.name })}>
              <View style={s.storeLeft}>
                <Text style={s.storeName}>{store.name}</Text>
                <View style={s.storeRow}>
                  <View style={s.routeChip}><Text style={s.routeChipText}>{store.route || 'No Route'}</Text></View>
                  {store.store_code ? <Text style={s.storeCode}>{store.store_code}</Text> : null}
                </View>
                {store.lastCollection
                  ? <Text style={s.lastCol}>Last: {new Date(store.lastCollection).toLocaleDateString('en-IN')}</Text>
                  : <Text style={s.lastCol}>No collections yet</Text>}
              </View>
              <View style={s.storeRight}>
                {store.pendingBalance > 0
                  ? <Text style={s.balanceBad}>{fmtINR(store.pendingBalance)}</Text>
                  : <Text style={s.balanceGood}>Cleared ✓</Text>}
                <Text style={s.chevron}>›</Text>
              </View>
            </TouchableOpacity>
          ))}
      </View>
      <View style={{ height: 20 }} />
    </ScrollView>
  );
}

function StatCard({ label, value, color, bg, icon }: any) {
  return (
    <View style={[s.statCard, { borderColor: color + '33' }]}>
      <Text style={s.statIcon}>{icon}</Text>
      <Text style={[s.statValue, { color }]}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  root:         { flex: 1, backgroundColor: colors.bg },
  center:       { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  header:       { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, paddingTop: 56 },
  greeting:     { fontSize: 20, fontWeight: '700', color: colors.text },
  date:         { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  avatarBtn:    { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  avatarText:   { color: colors.accent, fontWeight: '700', fontSize: 16 },
  statsRow:     { flexDirection: 'row', paddingHorizontal: 16, gap: 10, marginBottom: 24 },
  statCard:     { flex: 1, backgroundColor: colors.bgCard, borderRadius: 16, padding: 14, alignItems: 'center', borderWidth: 1 },
  statIcon:     { fontSize: 20, marginBottom: 6 },
  statValue:    { fontSize: 18, fontWeight: '800' },
  statLabel:    { fontSize: 10, color: colors.textMuted, marginTop: 2, textAlign: 'center' },
  section:      { paddingHorizontal: 16 },
  searchWrap:   { flexDirection: 'row', alignItems: 'center', marginBottom: 10, backgroundColor: colors.bgInput, borderRadius: 14, paddingHorizontal: 14, height: 46, borderWidth: 1, borderColor: colors.border },
  searchIcon:   { fontSize: 14, marginRight: 8 },
  searchInput:  { flex: 1, color: colors.text, fontSize: 14 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 12 },
  emptyCard:    { backgroundColor: colors.bgCard, borderRadius: 14, padding: 24, alignItems: 'center' },
  emptyText:    { color: colors.textMuted, fontSize: 14 },
  storeCard:    { backgroundColor: colors.bgCard, borderRadius: 16, padding: 16, marginBottom: 10, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.border },
  storeLeft:    { flex: 1 },
  storeName:    { fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 6 },
  storeRow:     { flexDirection: 'row', alignItems: 'center', gap: 8 },
  routeChip:    { backgroundColor: colors.bgHover, borderRadius: 20, paddingHorizontal: 8, paddingVertical: 2 },
  routeChipText:{ fontSize: 10, color: colors.textMuted, fontWeight: '600' },
  storeCode:    { fontSize: 10, color: colors.accent, fontFamily: 'monospace' },
  lastCol:      { fontSize: 11, color: colors.textDim, marginTop: 4 },
  storeRight:   { alignItems: 'flex-end' },
  balanceBad:   { fontSize: 15, fontWeight: '800', color: colors.danger },
  balanceGood:  { fontSize: 13, fontWeight: '600', color: colors.success },
  chevron:      { fontSize: 20, color: colors.textDim, marginTop: 4 },
});
