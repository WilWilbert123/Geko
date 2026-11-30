import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, TextInput } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import { useTheme } from '../hooks/useTheme';
import { useTransactions } from '../hooks/useTransactions';
import { PieChart, Search, X } from 'lucide-react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { TransactionItem } from '../components/home/RecentActivity';
import { SkeletonTransactionItem } from '../components/common/Skeleton';
import { subDays } from 'date-fns';
import { formatCurrency } from '../utils/formatters';

const SEGMENTS = ['All', 'Weekly', 'Monthly'];
const TYPE_FILTERS = [
  { key: 'all', label: 'All Types' },
  { key: 'expense', label: 'Expenses' },
  { key: 'income', label: 'Income' },
] as const;

export const HistoryScreen = () => {
  const { colors, isDark } = useTheme();
  const { transactions, isLoading } = useTransactions();
  const [segment, setSegment] = useState('All');
  const [typeFilter, setTypeFilter] = useState<'all' | 'expense' | 'income'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isFilterSkeleton, setIsFilterSkeleton] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setIsFilterSkeleton(true);
      const timer = setTimeout(() => setIsFilterSkeleton(false), 260);
      return () => clearTimeout(timer);
    }, [])
  );

  useEffect(() => {
    setIsFilterSkeleton(true);
    const timer = setTimeout(() => setIsFilterSkeleton(false), 220);
    return () => clearTimeout(timer);
  }, [segment, typeFilter]);

  const filteredTransactions = useMemo(() => {
    let list = [...transactions].sort((a, b) => Number(b.date) - Number(a.date));

    // Filter by date segment (Weekly = last 7 days, Monthly = last 30 days)
    const now = new Date();
    if (segment === 'Weekly') {
      const oneWeekAgo = subDays(now, 7).getTime();
      list = list.filter(t => t.date >= oneWeekAgo);
    } else if (segment === 'Monthly') {
      const oneMonthAgo = subDays(now, 30).getTime();
      list = list.filter(t => t.date >= oneMonthAgo);
    }

    // Filter by transaction type
    if (typeFilter !== 'all') {
      list = list.filter(t => t.type === typeFilter);
    }

    // Filter by search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(t =>
        (t.categoryId && t.categoryId.toLowerCase().includes(q)) ||
        (t.note && t.note.toLowerCase().includes(q)) ||
        (t.bankName && t.bankName.toLowerCase().includes(q)) ||
        String(t.amount).includes(q)
      );
    }

    return list;
  }, [transactions, segment, typeFilter, searchQuery]);

  const periodStats = useMemo(() => {
    let inflow = 0;
    let spent = 0;
    for (const t of filteredTransactions) {
      if (t.type === 'income') inflow += Number(t.amount || 0);
      else spent += Number(t.amount || 0);
    }
    return { inflow, spent, net: inflow - spent };
  }, [filteredTransactions]);

  const emptyState = (
    <Animated.View entering={FadeIn} style={styles.empty}>
      <View style={[styles.emptyIconBg, { backgroundColor: colors.surfaceHighlight }]}>
        <PieChart size={48} color={colors.primary} />
      </View>
      <Text style={[styles.emptyTitle, { color: colors.text }]}>No History Found</Text>
      <Text style={[styles.emptyText, { color: colors.textMuted }]}>
        {searchQuery ? 'No transactions match your search filter.' : 'No transactions recorded for this period.'}
      </Text>
    </Animated.View>
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.header}>
        {/* Search Input Bar */}
        <View style={[styles.searchBar, { backgroundColor: isDark ? 'rgba(51, 65, 85, 0.4)' : '#F1F5F9', borderColor: colors.border }]}>
          <Search size={18} color={colors.textMuted} />
          <TextInput
            style={[styles.searchInput, { color: colors.text }]}
            placeholder="Search activity, bank, note, amount..."
            placeholderTextColor={colors.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <X size={18} color={colors.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Segment Filter Controls */}
        <View style={[styles.segmentControl, { backgroundColor: colors.surfaceHighlight }]}>
          {SEGMENTS.map(s => (
            <TouchableOpacity
              key={s}
              style={[
                styles.segmentBtn,
                segment === s && { backgroundColor: colors.surface, shadowColor: '#000', elevation: 2 }
              ]}
              onPress={() => setSegment(s)}
            >
              <Text style={[
                styles.segmentText,
                { color: segment === s ? colors.text : colors.textMuted }
              ]}>
                {s}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Type Filter Chips + Live Summary Strip */}
        <View style={styles.subFilterRow}>
          <View style={styles.typeChips}>
            {TYPE_FILTERS.map((tf) => {
              const active = typeFilter === tf.key;
              return (
                <TouchableOpacity
                  key={tf.key}
                  style={[
                    styles.typeChip,
                    {
                      backgroundColor: active ? colors.primary : colors.surfaceHighlight,
                    },
                  ]}
                  onPress={() => setTypeFilter(tf.key)}
                >
                  <Text
                    style={[
                      styles.typeChipText,
                      { color: active ? '#FFFFFF' : colors.textMuted },
                    ]}
                  >
                    {tf.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {filteredTransactions.length > 0 && (
            <View style={styles.miniSummary}>
              <Text style={[styles.miniSummaryText, { color: '#EF4444' }]}>
                -{formatCurrency(periodStats.spent)}
              </Text>
              <Text style={[styles.miniSummaryText, { color: '#10B981' }]}>
                +{formatCurrency(periodStats.inflow)}
              </Text>
            </View>
          )}
        </View>
      </View>

      {(isLoading || isFilterSkeleton) ? (
        <View style={{ paddingHorizontal: 20, paddingTop: 10 }}>
          <SkeletonTransactionItem />
          <SkeletonTransactionItem />
          <SkeletonTransactionItem />
          <SkeletonTransactionItem />
          <SkeletonTransactionItem />
          <SkeletonTransactionItem />
        </View>
      ) : (
        <FlashList
          data={filteredTransactions}
          estimatedItemSize={76}
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 100 }}
          keyExtractor={(item) => item.id}
          renderItem={({ item, index }) => (
            <TransactionItem item={item} index={index} />
          )}
          ListEmptyComponent={emptyState}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 10,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    padding: 0,
  },
  segmentControl: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 12,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 8,
  },
  segmentText: {
    fontSize: 14,
    fontWeight: '600',
  },
  subFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  typeChips: {
    flexDirection: 'row',
    gap: 6,
  },
  typeChip: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 12,
  },
  typeChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  miniSummary: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  miniSummaryText: {
    fontSize: 12,
    fontWeight: '700',
  },
  empty: {
    padding: 40,
    alignItems: 'center',
    marginTop: 60,
  },
  emptyIconBg: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
});
