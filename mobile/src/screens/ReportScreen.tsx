// src/screens/ReportScreen.tsx
import React, { useState, useCallback } from 'react';
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, TouchableOpacity } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from '../lib/supabase';
import { colors } from '../theme/colors';

export default function ReportScreen() {
  const [loading,      setLoading]      = useState(true);
  const [collections,  setCollections]  = useState<any[]>([]);
  const [stats,        setStats]        = useState({ visited: 0, collected: 0, pendingBills: 0, avgPerStore: 0 });
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);

  const load = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const [colRes, billsRes] = await Promise.all([
      supabase.from('collections').select('*,stores(name)').eq('employee_id', user.id)
        .gte('collected_at', selectedDate + 'T00:00:00.000Z')
        .lt('collected_at',  selectedDate + 'T23:59:59.999Z')
        .order('collected_at', { ascending: false }),
      supabase.from('bills').select('id').neq('status','paid'),
    ]);

    const cols = colRes.data || [];
    setCollections(cols);
    const total    = cols.reduce((s: number, c: any) => s + c.amount_collected, 0);
    const visited  = new Set(cols.map((c: any) => c.store_id)).size;
    setStats({ visited, collected: total, pendingBills: (billsRes.data || []).length, avgPerStore: visited ? Math.round(total / visited) : 0 });
    setLoading(false);
  };

  useFocusEffect(useCallback(() => { setLoading(true); load(); }, [selectedDate]));

  const fmtINR  = (n: number) => '₹' + n.toLocaleString('en-IN');
  const fmtTime = (d: string) => new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });

  const changeDate = (days: number) => {
    const d = new Date(selectedDate);
    d.setDate(d.getDate() + days);
    setSelectedDate(d.toISOString().split('T')[0]);
  };

  return (
    <ScrollView style={s.root}>
      {/* Date selector */}
      <View style={s.datePicker}>
        <TouchableOpacity style={s.arrow} onPress={() => changeDate(-1)}><Text style={s.arrowText}>‹</Text></TouchableOpacity>
        <Text style={s.dateText}>{new Date(selectedDate).toLocaleDateString('en-IN', { weekday:'short', day:'numeric', month:'short', year:'numeric' })}</Text>
        <TouchableOpacity style={s.arrow} onPress={() => changeDate(1)}><Text style={s.arrowText}>›</Text></TouchableOpacity>
      </View>

      {loading ? <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} /> : <>
        {/* Stats Grid */}
        <View style={s.statsGrid}>
          <StatCard icon="🏪" label="Stores Visited"   value={String(stats.visited)}       color={colors.accent}  />
          <StatCard icon="💰" label="Amount Collected" value={fmtINR(stats.collected)}     color={colors.success} />
          <StatCard icon="📋" label="Pending Bills"    value={String(stats.pendingBills)}   color={colors.danger}  />
          <StatCard icon="📊" label="Avg Per Store"    value={fmtINR(stats.avgPerStore)}    color={colors.purple}  />
        </View>

        {/* Collections List */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>Today's Collections</Text>
          {collections.length === 0
            ? <View style={s.empty}><Text style={s.emptyIcon}>📭</Text><Text style={s.emptyText}>No collections recorded for this date</Text></View>
            : collections.map((c, i) => (
              <View key={i} style={s.colCard}>
                <View style={s.colIcon}><Text style={s.colIconText}>💵</Text></View>
                <View style={s.colBody}>
                  <Text style={s.colStore}>{(c.stores as any)?.name || 'Unknown Store'}</Text>
                  <Text style={s.colTime}>{fmtTime(c.collected_at)}</Text>
                </View>
                <Text style={s.colAmt}>{fmtINR(c.amount_collected)}</Text>
              </View>
            ))}
        </View>

        {/* Total */}
        {collections.length > 0 && (
          <View style={s.totalCard}>
            <Text style={s.totalLabel}>Total Collected</Text>
            <Text style={s.totalVal}>{fmtINR(stats.collected)}</Text>
          </View>
        )}
      </>}
      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

function StatCard({ icon, label, value, color }: any) {
  return (
    <View style={[rs.statCard, { borderColor: color + '33' }]}>
      <Text style={rs.statIcon}>{icon}</Text>
      <Text style={[rs.statVal, { color }]}>{value}</Text>
      <Text style={rs.statLabel}>{label}</Text>
    </View>
  );
}

const rs = StyleSheet.create({
  statCard:  { flex: 1, backgroundColor: colors.bgCard, borderRadius: 16, padding: 14, alignItems: 'center', borderWidth: 1 },
  statIcon:  { fontSize: 22, marginBottom: 6 },
  statVal:   { fontSize: 17, fontWeight: '800' },
  statLabel: { fontSize: 10, color: colors.textMuted, marginTop: 2, textAlign: 'center' },
});

const s = StyleSheet.create({
  root:         { flex: 1, backgroundColor: colors.bg },
  datePicker:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 },
  arrow:        { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.bgCard, alignItems: 'center', justifyContent: 'center' },
  arrowText:    { color: colors.text, fontSize: 22, fontWeight: '700' },
  dateText:     { fontSize: 15, fontWeight: '700', color: colors.text },
  statsGrid:    { flexDirection: 'row', flexWrap: 'wrap', padding: 16, gap: 10 },
  section:      { paddingHorizontal: 16, marginBottom: 16 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 12 },
  empty:        { backgroundColor: colors.bgCard, borderRadius: 14, padding: 32, alignItems: 'center' },
  emptyIcon:    { fontSize: 32, marginBottom: 8 },
  emptyText:    { color: colors.textMuted, textAlign: 'center', fontSize: 14 },
  colCard:      { backgroundColor: colors.bgCard, borderRadius: 14, padding: 14, marginBottom: 8, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.border },
  colIcon:      { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.successSoft, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  colIconText:  { fontSize: 18 },
  colBody:      { flex: 1 },
  colStore:     { fontSize: 14, fontWeight: '700', color: colors.text },
  colTime:      { fontSize: 12, color: colors.textDim, fontFamily: 'monospace', marginTop: 2 },
  colAmt:       { fontSize: 16, fontWeight: '800', color: colors.success },
  totalCard:    { margin: 16, backgroundColor: colors.successSoft, borderRadius: 16, padding: 20, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1, borderColor: colors.success + '44' },
  totalLabel:   { fontSize: 14, color: colors.success, fontWeight: '600' },
  totalVal:     { fontSize: 22, fontWeight: '800', color: colors.success },
});
