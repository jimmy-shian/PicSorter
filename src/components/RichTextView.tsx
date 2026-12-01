import React, { useMemo } from 'react';
import { Linking, StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import { parseInlineRuns, parseRichBlocks, type InlineRun } from '@/lib/rich-text-parser';

const DEFAULT_LINK_COLOR = '#38bdf8';

export function renderInlineRunsView(
  runs: InlineRun[],
  baseColor: string,
  strongColor: string,
  linkColor = DEFAULT_LINK_COLOR,
) {
  return runs.map((run, i) => {
    const deco =
      run.underline && run.strike
        ? 'underline line-through'
        : run.underline
          ? 'underline'
          : run.strike
            ? 'line-through'
            : undefined;
    return (
      <Text
        key={i}
        onPress={run.href ? () => void Linking.openURL(run.href!).catch(() => undefined) : undefined}
        style={{
          fontWeight: run.bold ? '700' : undefined,
          fontStyle: run.italic ? 'italic' : undefined,
          textDecorationLine: deco,
          fontFamily: run.code ? 'monospace' : undefined,
          color: run.color || (run.href ? linkColor : run.mark ? '#fde68a' : run.bold ? strongColor : baseColor),
          backgroundColor:
            run.backgroundColor ||
            (run.mark ? 'rgba(251,191,36,0.24)' : run.code ? 'rgba(148,163,184,0.18)' : undefined),
        }}>
        {run.text}
      </Text>
    );
  });
}

interface RichInlineTextProps {
  source: string;
  baseColor: string;
  strongColor?: string;
  linkColor?: string;
  style?: StyleProp<TextStyle>;
}

export function RichInlineText({
  source,
  baseColor,
  strongColor = baseColor,
  linkColor = DEFAULT_LINK_COLOR,
  style,
}: RichInlineTextProps) {
  const runs = useMemo(() => parseInlineRuns(source), [source]);
  return <Text style={style}>{renderInlineRunsView(runs, baseColor, strongColor, linkColor)}</Text>;
}

interface RichTextBlocksProps {
  source: string;
  bg: string;
  text: string;
  muted: string;
  border: string;
  linkColor?: string;
}

export function RichTextBlocks({
  source,
  bg,
  text,
  muted,
  border,
  linkColor = DEFAULT_LINK_COLOR,
}: RichTextBlocksProps) {
  const blocks = useMemo(() => parseRichBlocks(source), [source]);

  return (
    <View style={styles.container}>
      {blocks.map((block, idx) => {
        if (block.type === 'hr') {
          return <View key={idx} style={[styles.hr, { backgroundColor: border }]} />;
        }
        if (block.type === 'code') {
          return (
            <View key={idx} style={[styles.codeBlock, { backgroundColor: bg, borderColor: border }]}>
              <Text style={[styles.codeText, { color: text }]}>{block.content}</Text>
            </View>
          );
        }
        if (block.type === 'heading') {
          const fs = block.level === 1 ? 18 : block.level === 2 ? 16.5 : 15.5;
          return (
            <Text
              key={idx}
              style={{
                fontSize: fs,
                fontWeight: '800',
                lineHeight: fs * 1.4,
                color: text,
                textAlign: block.align,
              }}>
              {renderInlineRunsView(block.runs, text, text, linkColor)}
            </Text>
          );
        }
        if (block.type === 'quote') {
          return (
            <View key={idx} style={[styles.quoteBlock, { borderLeftColor: linkColor }]}>
              <Text style={[styles.bodyText, { color: text }]}>
                {renderInlineRunsView(block.runs, text, text, linkColor)}
              </Text>
            </View>
          );
        }
        if (block.type === 'list') {
          return (
            <View key={idx} style={styles.list}>
              {block.items.map((itemRuns, li) => (
                <View key={li} style={styles.listRow}>
                  <Text style={[styles.bodyText, { color: muted }]}>
                    {block.ordered ? `${li + 1}.` : '•'}
                  </Text>
                  <Text style={[styles.bodyText, styles.listItemText, { color: muted }]}>
                    {renderInlineRunsView(itemRuns, muted, text, linkColor)}
                  </Text>
                </View>
              ))}
            </View>
          );
        }
        return (
          <Text key={idx} style={[styles.bodyText, { color: muted, textAlign: block.align }]}>
            {renderInlineRunsView(block.runs, muted, text, linkColor)}
          </Text>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 8,
  },
  hr: {
    height: 1,
    marginVertical: 4,
  },
  codeBlock: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  codeText: {
    fontFamily: 'monospace',
    fontSize: 12.5,
    lineHeight: 19,
  },
  quoteBlock: {
    borderLeftWidth: 3,
    paddingLeft: 10,
    paddingVertical: 4,
    backgroundColor: 'rgba(56,189,248,0.08)',
    borderRadius: 6,
  },
  list: {
    gap: 4,
    paddingLeft: 4,
  },
  listRow: {
    flexDirection: 'row',
    gap: 8,
  },
  listItemText: {
    flex: 1,
  },
  bodyText: {
    fontSize: 15,
    lineHeight: 23,
  },
});
