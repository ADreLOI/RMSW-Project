# Analisi da fare dopo la campagna sulle 75 giornate

Decisioni discusse il 9 dicembre 2026, prima di esaminare gli esiti delle 1.650 missioni. Usare questo promemoria per preparare la sezione Risultati della web app, le slide e il nuovo report.

## Confronto principale

La formulazione proposta per RQ1 è «Nelle condizioni costiere simulate, come cambiano il tempo necessario a rilevare tutto il fondale e le osservazioni sonar ripetute quando le barche anticipano gli ordini prima di una possibile disconnessione?». Confronto principale S4-T con S2, appaiando per data, area e profilo radio. Onde e correnti possono modificare l’avanzamento relativo delle barche. La prova con blackout di durata imposta resta un approfondimento sul meccanismo. Per RQ2 confrontare S4-T con S3; per RQ3 confrontare S4-T e S4-P sulle stesse osservazioni e poi negli esiti delle missioni.

Il rilievo è completo al primo istante in cui i due sonar insieme hanno osservato tutti i pixel bersaglio. Un’attesa intermedia conta nel tempo trascorso. I 450 minuti sono la finestra comune di osservazione, fissata prendendo a riferimento le 7,5 ore a 5 nodi riportate per il WAM-V 16. La velocità di rilievo simulata è 4 nodi. La carica residua si valuta separatamente. [Fonte del produttore, p. 8](https://investors.oceanpowertechnologies.com/static-files/7da936fc-cc36-47f5-a8bb-438648db7d25#page=8)

## Checklist sui risultati

- [x] Verificata la presenza nel report di 1.650 missioni su 75 date e 300 valutazioni radio di riferimento. Usare questo archivio per tutte le figure principali.
- [ ] Per ciascuna combinazione area–radio, mostrare la curva delle missioni che hanno già raggiunto il 100% in funzione del tempo. A **300, 360, 420 e 450 minuti**, riportare **n/75 e percentuale** per strategia, contando anche i completamenti esattamente sulla soglia. Tutte le date restano nel denominatore. Riutilizzare la curva a gradini già presente nella dashboard e controllare che il suo ultimo valore coincida con il conteggio finale.
- [ ] Riportare copertura finale, osservazioni sonar ripetute, tempi dei rilievi riusciti e differenze di tempo sulle date in cui entrambe le strategie finiscono. Contare a parte le date in cui finisce soltanto una delle due o nessuna. Esaminare i casi estremi tramite i log di rotta, chilometri e attese senza ordini durante una disconnessione. Distinguere il raggiungimento del 100% dalla conclusione delle passate.
- [ ] Per i casi incompleti, distinguere fine delle passate con lacune e scadenza della finestra. Per la **stima del recupero ideale**, ricostruire i pixel scoperti e le due posizioni finali, pianificare passate e collegamenti navigabili, assumere velocità dichiarata, mare calmo e radio disponibile. Usare il maggiore dei due tempi di percorso in parallelo e verificare che il piano copra i pixel residui. Presentare separatamente copertura osservata e minuti aggiuntivi stimati.
- [ ] Stimare per barca e per flotta i Wh di propulsione, radio, sonar e computer. Adattare l’analisi energetica esistente alla nuova geometria; documentare modello del sonar, assorbimento e periodi di attività. Per un rilievo completo conteggiare l’energia fino alla prima copertura integrale; per uno incompleto fino all’ultima osservazione. Riportare a parte avvicinamento, rientro e margine energetico per ciascuna barca con le capacità di batteria ipotizzate. [Metodo energetico esistente](consumi-missioni-costiere.md)
- [ ] Calcolare **Wh della flotta per ettaro distinto rilevato**, affiancando percentuale coperta e Wh totali allo stesso istante. Contare una sola volta l’area osservata più volte. Per area coperta nulla il rapporto è indefinito. Confrontare direttamente Wh e minuti per lo stesso lavoro sulle giornate in cui entrambe le strategie completano la mappa.
- [ ] Rendere disponibili in **Risultati** i grafici e le tabelle scelti per presentazione e report, con unità e denominatori visibili.

## Punto di partenza nel codice

### Accordi per la presentazione dei confronti

- Panoramica di tutte e sei le strategie nei quattro scenari sito–radio. S1 è la stessa missione per le due bande. In tabella indicare tempo osservato al 100% oppure copertura e tempo all'ultima osservazione. Per un recupero ideale fattibile aggiungere minuti residui e tempo totale con etichetta testuale **stimato, recupero ideale**; se il percorso non è verificabile lasciare il valore indisponibile. Medie dei completamenti e curve usano soltanto eventi osservati, con tutte le 75 date nel denominatore delle curve.
- RQ1 e RQ2 includono anche S4-P rispettivamente contro S2 e S3, accanto ai confronti principali con S4-T. RQ3 confronta i predittori sulle osservazioni comuni. Leggere congiuntamente completamenti, differenze di tempo sulle date completate da entrambe, ripetizioni, Wh e costi di comunicazione e calcolo. Presentare separatamente il costo aggiuntivo del rientro dalla posizione di ciascuna barca al termine osservato, anche per le missioni incomplete. Usare l'accesso di Houghs Neck per Rainsford e quello di Georges Island per The Narrows, ricalcolando le distanze sulla geometria delle 75 giornate.

### Riferimenti energetici da usare nella post-elaborazione

| Componente | Dato disponibile | Applicazione proposta |
|---|---|---|
| WAM-V 16 | Due motori da 3 kW di targa. [Ocean Power Technologies](https://oceanpowertechnologies.com/products/unmanned-surface-vehicles/wam-v-16/) | Applicare gli scenari di lavoro e attesa già documentati. Manca una misura della potenza elettrica durante le nostre rotte a 4 nodi. |
| R2Sonic Sonic 2022 | Il manuale riporta 35 W medi per la configurazione subacquea e 54 W per testa più interfaccia SIM nelle condizioni della tabella 12. [Manuale, §12.4](https://www.ilinks.us/documents/R2Sonic%202024%20Operation%20Manual%20v4.1%20r001-20120329.pdf#page=121) | Per una catena di rilievo con SIM proponiamo 54 W per barca durante il rilievo, sonar spento al rientro. L'alternativa con sonar acceso solo durante le passate serve a valutare l'effetto delle ore di accensione. |
| BulletAC-IP67 | 7 W massimi per apparato. [Ubiquiti](https://techspecs.ui.com/uisp/wireless/bulletac-ip67) | Calcolare un tetto sui Wh nelle ore di accensione. Contare traffico e ritentativi a parte. |
| Raspberry Pi 4 Model B o Jetson Nano | Pi: 600 mA tipici per la sola scheda attiva, circa 3 W a 5 V. Nano: modalità da 5 e 10 W. [Raspberry Pi](https://www.raspberrypi.com/documentation/computers/raspberry-pi.html) · [NVIDIA](https://forums.developer.nvidia.com/t/how-to-set-jetson-nano-cpu-frequency/164062) | Una sola piattaforma per barca in ciascuno scenario, accesa durante rilievo e rientro. I valori sono riferimenti di scheda. Il costo incrementale del predittore in Wh richiederebbe misure sotto il suo carico specifico. |

### Output del lanciatore

Il launcher produce `code/simulator/results/lab/coastal-all75/campaign/report.json` e `paired-contrasts.csv`. Il campo `full` nelle righe del report contiene i secondi alla prima copertura completa oppure un valore nullo. La curva `byTime` in `code/webapp/static/coastal.js` utilizza già questo campo. I quattro conteggi, il recupero ideale e la stima energetica completa di sonar rientrano nella post-elaborazione. Percorsi e copertura residua si ricostruiscono dai log delle singole missioni e dalle griglie della campagna.
