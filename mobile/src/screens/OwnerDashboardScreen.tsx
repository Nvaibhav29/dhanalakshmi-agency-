// src/screens/OwnerDashboardScreen.tsx
import React, { useCallback } from 'react';
import {
  View, Text, ScrollView, StyleSheet, TouchableOpacity, RefreshControl,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from '../lib/supabase';
import { colors } from '../theme/colors';

function fmtINR(n: number) {
  return '₹' + Number(n || 0).toLocaleString('en-IN');
}
function todayIST() {
  return new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().split('T')[0];
}
function fmtTime(d: string) {
  return new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });
}

export default function OwnerDashboardScreen() {
  const [loading, setLoading]   = React.useState(true);
  const [stats,   setStats]     = React.useState({ outstanding: 0, todayTotal: 0, activeStores: 0, pendingBills: 0, todayCount: 0 });
  const [recent,  setRecent]    = React.useState<any[]>([]);
  const [greeting, setGreeting] = React.useState('morning');

  const load = async () => {
    const h = new Date(Date.now() + 5.5 * 60 * 60 * 1000).getHours();
    setGreeting(h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening');

    const today = todayIST();
    const todayStart = today + 'T00:00:00+05:30';
    const todayEnd   = today + 'T23:59:59+05:30';

    const [storesRes, billsRes, todayColRes, recentColRes] = await Promise.all([
      supabase.from('stores').select('id', { count: 'exact', head: true }).eq('is_active', true),
      supabase.from('bills').select('balance,status'),
      supabase.from('collections').select('amount_collected').gte('collected_at', todayStart).lte('collected_at', todayEnd),
      supabase.from('collections')
        .select('amount_collected,collected_at,stores(name),profiles(name)')
        .order('collected_at', { ascending: false }).limit(8),
    ]);

    const bills       = billsRes.data || [];
    const todayCols   = todayColRes.data || [];
    const outstanding = bills.filter(b => b.status !== 'paid').reduce((s: number, b: any) => s + (b.balance || 0), 0);
    const todayTotal  = todayCols.reduce((s: number, c: any) => s + (c.amount_collected || 0), 0);

    setStats({
      outstanding,
      todayTotal,
      activeStores: storesRes.count || 0,
      pendingBills: bills.filter(b => b.status !== 'paid').length,
      todayCount:   todayCols.length,
    });
    setRecent(recentColRes.data || []);
    setLoading(false);
  };

  useFocusEffect(useCallback(() => { setLoading(true); load(); }, []));

  return (
    <ScrollView style={s.root} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.accent} />}>
      {/* Greeting */}
      <View style={s.greetRow}>
        <View style={s.avatar}><Text style={s.avatarTxt}>O</Text></View>
        <View>
          <Text style={s.greetSub}>Good {greeting},</Text>
          <Text style={s.greetName}>Owner</Text>
        </View>
        <View style={s.todayBadge}>
          <Text style={s.todayBadgeText}>{stats.todayCount} collections today</Text>
        </View>
      </View>

      {/* Stat cards 2x2 */}
      <View style={s.grid}>
        <StatCard icon="💰" label="Outstanding"    value={fmtINR(stats.outstanding)}  color={colors.danger}  />
        <StatCard icon="✅" label="Collected Today" value={fmtINR(stats.todayTotal)}  color={colors.success} />
        <StatCard icon="🏪" label="Active Stores"   value={String(stats.activeStores)} color={colors.accent}  />
        <StatCard icon="📋" label="Pending Bills"   value={String(stats.pendingBills)} color={colors.warning} />
      </View>

      {/* Recent Collections */}
      <Text style={s.sectionTitle}>Recent Collections</Text>
      {recent.length === 0 && !loading
        ? <View style={s.empty}><Text style={s.emptyIcon}>📭</Text><Text style={s.emptyText}>No collections yet</Text></View>
        : recent.map((c, i) => (
          <View key={i} style={s.colCard}>
            <View style={s.colIcon}><Text>💵</Text></View>
            <View style={s.colBody}>
              <Text style={s.colStore}>{(c.stores as any)?.name || '—'}</Text>
              <Text style={s.colMeta}>{(c.profiles as any)?.name || '—'} · {fmtTime(c.collected_at)}</Text>
            </View>
            <Text style={s.colAmt}>+{fmtINR(c.amount_collected)}</Text>
          </View>
        ))
      }
      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

function StatCard({ icon, label, value, color }: any) {
  return (
    <View style={[s.statCard, { borderColor: color + '33' }]}>
      <Text style={s.statIcon}>{icon}</Text>
      <Text style={[s.statVal, { color }]}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  root:          { flex: 1, backgroundColor: colors.bg },
  greetRow:      { flexDirection: 'row', alignItems: 'center', padding: 16, paddingBottom: 8, gap: 12 },
  avatar:        { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  avatarTxt:     { color: '#fff', fontWeight: '800', fontSize: 16 },
  greetSub:      { fontSize: 11, color: colors.textMuted },
  greetName:     { fontSize: 16, fontWeight: '700', color: colors.text },
  todayBadge:    { marginLeft: 'auto', backgroundColor: colors.accentSoft, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 },
  todayBadgeText:{ fontSize: 11, fontWeight: '700', color: colors.accent },
  grid:          { flexDirection: 'row', flexWrap: 'wrap', gap: 10, padding: 16, paddingTop: 8 },
  statCard:      { width: '47%', backgroundColor: colors.bgCard, borderRadius: 16, padding: 14, alignItems: 'center', gap: 4, borderWidth: 1 },
  statIcon:      { fontSize: 22 },
  statVal:       { fontSize: 17, fontWeight: '800' },
  statLabel:     { fontSize: 10, color: colors.textMuted, textAlign: 'center' },
  sectionTitle:  { fontSize: 16, fontWeight: '700', color: colors.text, paddingHorizontal: 16, marginBottom: 8 },
  colCard:       { backgroundColor: colors.bgCard, borderRadius: 14, padding: 14, marginHorizontal: 16, marginBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: colors.border },
  colIcon:       { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.successSoft, alignItems: 'center', justifyContent: 'center' },
  colBody:       { flex: 1 },
  colStore:      { fontSize: 14, fontWeight: '700', color: colors.text },
  colMeta:       { fontSize: 11, color: colors.textMuted, marginTop: 2 },
  colAmt:        { fontSize: 15, fontWeight: '800', color: colors.success },
  empty:         { alignItems: 'center', padding: 40 },
  emptyIcon:     { fontSize: 40, marginBottom: 12 },
  emptyText:     { fontSize: 14, color: colors.textMuted },
});
