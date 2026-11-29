// The file view's code: numbered lines in the chat code font, colored by the conversation's own
// highlighter (SyntaxText.tsx, highlight.js with the web's grammars), the target range of a link tinted
// and brought to the middle (web FilePreview CodeLines). Lines are drawn by a FlatList, which keeps only the
// lines near the screen, as the web virtualizes them (codeLines.ts). Unwrapped, the lines scroll sideways
// together under a gutter that scrolls with them; wrapped, a line takes as many rows as it needs. Code past
// SYNTAX_MAX_CHARS stays plain (a phone should not parse a whole log for its colors).
import { useMemo, useRef, useState } from "react";
import { FlatList, ScrollView, StyleSheet, View } from "react-native";
import { codeBody, displayColumns, widestLine } from "../../../../web/src/components/files/codeLines.ts";
import { syntaxLanguageForPath } from "../../../../web/src/lib/syntaxLanguages.ts";
import { splitSyntaxLines, type SyntaxToken } from "../../../../web/src/lib/syntaxTokens.ts";
import { fonts, usePalette } from "../../theme.ts";
import { type } from "../../typography.ts";
import { useChrome } from "../ui/useChrome.ts";
import { Text } from "../ui/Text.tsx";
import { SyntaxTokens, useSyntaxTokens } from "../SyntaxText.tsx";
import type { ReactNode } from "react";

const PROBE = "0000000000";
/** The gutter's padding on both sides (the web's px-3) and the text's end padding (pe-4). */
const GUTTER_PAD = 24;
const END_PAD = 16;
const LINE_DEFAULT = type.code.lineHeight;

export function CodeLines(props: { path: string; text: string; line?: number | undefined; endLine?: number | undefined; wrap: boolean; footer: ReactNode }) {
  const { wrap } = props;
  const p = usePalette();
  const c = useChrome();
  const body = useMemo(() => codeBody(props.text), [props.text]);
  const plain = useMemo(() => body.split("\n"), [body]);
  const language = useMemo(() => syntaxLanguageForPath(props.path), [props.path]);
  const tokens = useSyntaxTokens(body, language);
  const lines = useMemo<ReadonlyArray<ReadonlyArray<SyntaxToken>> | null>(() => (tokens ? splitSyntaxLines(tokens) : null), [tokens]);
  const count = plain.length;
  const digits = String(count).length;
  const from = props.line ?? 0;
  const to = props.endLine ?? props.line ?? 0;

  // One monospace column's width and one line's height, measured in the lines' own font (the display
  // settings scale both, so the constants are only the first guess).
  const [charW, setCharW] = useState(type.code.fontSize * 0.6);
  const [lineH, setLineH] = useState<number>(LINE_DEFAULT);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const columns = useMemo(() => (wrap ? 0 : displayColumns(plain[widestLine(plain.map(displayColumns))] ?? "")), [plain, wrap]);
  const gutterW = Math.ceil(digits * charW) + GUTTER_PAD;
  const contentW = Math.max(box.width, gutterW + Math.ceil(columns * charW) + END_PAD + 8);

  const list = (
    <FlatList
      data={plain}
      keyExtractor={(_, i) => String(i)}
      extraData={`${from}:${to}:${lines ? 1 : 0}:${wrap ? 1 : 0}:${gutterW}:${lineH}`}
      {...(wrap ? null : { getItemLayout: (_d: unknown, index: number) => ({ length: lineH, offset: lineH * index, index }) })}
      {...(!wrap && from >= 1 && from <= count ? { initialScrollIndex: Math.max(0, from - 1 - 4) } : null)}
      initialNumToRender={40}
      windowSize={11}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={<View style={{ height: 8 }} />}
      ListFooterComponent={<View>{props.footer}</View>}
      renderItem={({ item, index }) => {
        const n = index + 1;
        const hit = n >= from && n <= to;
        const row = lines?.[index];
        return (
          <View style={[styles.line, { minHeight: lineH }, hit ? { backgroundColor: c.warningNotice } : null]}>
            <Text style={[styles.gutter, { width: gutterW, color: p.muted }]}>{n}</Text>
            <Text
              selectable
              numberOfLines={wrap ? undefined : 1}
              ellipsizeMode="clip"
              style={[styles.code, wrap ? { flex: 1, minWidth: 0 } : { width: Math.ceil(displayColumns(item) * charW) + END_PAD + 8 }, { color: p.text }]}
            >
              {row && row.length > 0 ? <SyntaxTokens tokens={row} /> : item || " "}
            </Text>
          </View>
        );
      }}
    />
  );

  return (
    <View style={styles.fill} onLayout={(e) => setBox({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
      <Text
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.code, styles.probe]}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width / PROBE.length;
          if (w > 0 && Math.abs(w - charW) > 0.01) setCharW(w);
          const h = e.nativeEvent.layout.height;
          if (h > 0 && Math.abs(h - lineH) > 0.01) setLineH(h);
        }}
      >
        {PROBE}
      </Text>
      {box.height === 0 ? null : wrap ? (
        <View style={{ width: box.width, height: box.height }}>{list}</View>
      ) : (
        <ScrollView horizontal style={styles.fill} showsHorizontalScrollIndicator contentContainerStyle={{ width: contentW }}>
          <View style={{ width: contentW, height: box.height }}>{list}</View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  line: { flexDirection: "row", alignItems: "flex-start" },
  gutter: { fontFamily: fonts.mono, fontSize: type.code.fontSize, lineHeight: LINE_DEFAULT, textAlign: "right", paddingHorizontal: 12 },
  code: { fontFamily: fonts.mono, fontSize: type.code.fontSize, lineHeight: LINE_DEFAULT, paddingRight: END_PAD },
  probe: { position: "absolute", opacity: 0, top: 0, left: 0 },
});
