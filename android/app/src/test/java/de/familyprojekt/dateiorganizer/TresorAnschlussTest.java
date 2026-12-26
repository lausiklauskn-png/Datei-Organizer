package de.familyprojekt.dateiorganizer;

import de.familyprojekt.tresor.DateiAblage;
import de.familyprojekt.tresor.Fach;
import de.familyprojekt.tresor.TresorOrdner;
import de.familyprojekt.tresor.Uebergaben;
import java.io.File;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;
import static org.junit.Assert.*;

/** 0.4.63: halbes Inhaltsverzeichnis im Pro-Tresor über den Anschluss des Organizers. Gegenproben: tools/native/gegenprobe-tresor.mjs. Nur erfundene Daten. */
public class TresorAnschlussTest {
    private static final String WORT = "Erfundenes Kennwort 1", STAENDE = "Tresorordner/verzeichnis/eingang-familienakte/datei-organizer";
    @Rule public TemporaryFolder ordner = new TemporaryFolder();

    private static byte[] b(String s) { return s.getBytes(StandardCharsets.UTF_8); }
    private DateiAblage ablage() { return new DateiAblage(ordner.getRoot()); }
    private TresorAnschluss offen() throws IOException { TresorAnschluss a = new TresorAnschluss(); a.uebernehmen(TresorAnschluss.oeffnen(ablage(), WORT)); return a; }
    private static String senden(TresorAnschluss a, String n) throws IOException { return a.senden(Fach.FAMILIENAKTE_APP, "do-" + n, "organizer:" + n, n + ".txt", "text/plain", b("Brief " + n)).id; }
    private File neuester() { File[] f = new File(ordner.getRoot(), STAENDE).listFiles((d, n) -> n.startsWith("v-")); Arrays.sort(f); return f[f.length - 1]; }
    private static void halbieren(File f) throws IOException { try (RandomAccessFile r = new RandomAccessFile(f, "rw")) { r.setLength(r.length() / 2); } }

    @Test public void halberStandHinweisBriefDavorLesbarNichtsDoppelt() throws Exception {
        TresorOrdner.anlegen(ablage(), Fach.FAMILIENAKTE_APP, WORT).close();
        TresorAnschluss a = offen(); String eins = senden(a, "eins"), zwei = senden(a, "zwei");
        assertTrue("ohne Schaden kein Hinweis", a.hinweise().isEmpty()); a.schliessen();
        File halb = neuester(); halbieren(halb);

        a = offen(); List<Map<String, Object>> h = a.hinweise(); // schon die Antwort auf das Entsperren trägt ihn
        assertEquals(1, h.size()); assertEquals("abgeschnitten", h.get(0).get("art")); assertEquals("datei-organizer", h.get(0).get("schreiber"));
        try (TresorOrdner fa = TresorOrdner.oeffnen(ablage(), Fach.FAMILIENAKTE_APP, WORT)) {
            fa.heilenErlauben(); Uebergaben u = new Uebergaben(fa);
            assertEquals(1, u.offen().size()); assertArrayEquals(b("Brief eins"), u.lesen(eins));
            assertEquals("dieselbe Datei, kein Doppel", zwei, senden(a, "zwei")); assertEquals(eins, senden(a, "eins"));
            assertFalse("der Hinweis bleibt in jeder Antwort", a.hinweise().isEmpty());
            assertEquals(2, u.offen().size()); assertArrayEquals(b("Brief zwei"), u.lesen(zwei));
        }
        assertFalse(halb.exists()); assertTrue("nichts gelöscht", new File(halb.getParentFile(), "beiseite-abgeschnitten-" + halb.getName()).isFile());
        a.schliessen(); a = offen(); assertEquals("auch nach einem Neustart", 1, a.hinweise().size()); a.schliessen();
        assertTrue(a.hinweise().isEmpty());
        try { senden(a, "drei"); fail(); } catch (IOException e) { assertEquals("DO_TRESOR_GESPERRT", e.getMessage()); }
    }

    @Test public void falschesPasswortNeuerVersuchUndHalberPlatzGenannt() throws Exception {
        TresorOrdner.anlegen(ablage(), Fach.FAMILIENAKTE_APP, WORT).close();
        assertEquals("Das Passwort passt nicht. Bitte noch einmal versuchen.", versuch());
        Files.write(new File(ordner.getRoot(), "Tresorordner/kennwort-11111111-1111-1111-1111-111111111111.json").toPath(), b("{\"halb"));
        assertTrue(versuch().contains("Passwort-Platz unlesbar")); offen().schliessen(); // das richtige öffnet trotzdem
        assertNull("ein anderer Fehler ist kein falsches Passwort", TresorAnschluss.nochEinmal(new IOException("TRESOR_ORDNER_NICHT_ERREICHBAR")));
    }
    private String versuch() { try { TresorAnschluss.oeffnen(ablage(), "Ganz falsches Wort"); return "offen"; } catch (IOException e) { return TresorAnschluss.nochEinmal(e); } }
}
