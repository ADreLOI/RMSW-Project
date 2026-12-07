# Protocollo supplementare del 3 dicembre

Queste analisi esplorative sono state progettate dopo la campagna del 2 dicembre. Il confronto primario conserva tutte le 924 missioni e usa la data come unità appaiata. Tabella e curve riportano successi, tempo dei soli successi e tempo ristretto alla copertura sonar con limite 450 minuti. Si confrontano anche ripetizioni, traffico e distanza di S5 rispetto a S2 sulla stessa data.

Per le prove online supplementari usiamo entrambe le aree e la prima data cronologica di ciascun tercile di altezza media d'onda del disegno originale. Nello stesso blocco tutte le prove usano gli stessi campi, punti di partenza e numeri pseudocasuali. Profilo a 2,412 GHz, MCS0 fisso a 6,5 Mbit/s. S2, S3 e S4-T isolano coordinamento reattivo, coda lunga e previsione. I sei blocchi costituiscono un confronto descrittivo. Le date appartengono alla campagna già studiata.

* **Potenza.** Usare 18 dBm (assetto di Yamamoto), 15 e 12 dBm, riduzioni di circa metà e tre quarti della potenza RF rispetto al riferimento. A parità di guadagno, applicare la variazione su entrambe le radio. Registrare il tempo totale delle trasmissioni simulate, inclusi beacon, ritentativi e ACK effettivamente trasmessi. Energia RF in uscita = watt di trasmissione × secondi di trasmissione delle due radio. La potenza elettrica in ricezione, idle e trasmissione del dispositivo richiede caratterizzazione separata. Fonti: [Yamamoto et al.](https://doi.org/10.3390/jmse7090290), [scheda Bullet AC](https://dl.ui.com/datasheets/bullet_ac/Bullet_AC_DS.pdf).
* **Durata controllata.** Sulla rotta S1 di calibrazione del 2 giugno, per ogni area, prendere il primo inizio di blackout chiuso e i quartili empirici inferiore e superiore delle durate chiuse (osservazione più vicina). Riprodurre il segnale registrato prima di quell'istante, poi impedire ogni consegna per la durata assegnata e ripristinare il canale ideale. In ogni coppia la storia prima dell'intervento è identica per una data strategia. La propagazione naturale resta nel confronto di potenza. Misurare l'effetto sul tempo ristretto e sul vantaggio di S4-T rispetto a S2.
* **Ordini superati.** A metà della finestra di osservazione comune, il committente ritira il settore orientale (passate con punto medio a est della mediana dei punti medi). È un cambio sintetico di incarico, uguale per tutte le strategie. Il capofila aggiorna il piano sul posto. L'altra barca applica la revisione alla ricezione del primo beacon del capofila con il numero di revisione (4 byte, settore concordato prima del lancio). Un incarico iniziato viene terminato; gli incarichi ritirati ancora in coda vengono scartati. Confrontare con avviso immediato per entrambe le barche, a parità di payload radio e obiettivo residuo. Misurare ordini annullati, ritardo dell'avviso, passate superate iniziate dopo la revisione e tempo al completamento delle passate ancora richieste. Se la missione termina prima dell'intervento, registrare esposizione zero. La scelta di metà finestra e metà area è uno stress test dichiarato; le [linee guida CHS](https://cartes.gc.ca/data-gestion/guidelines-directrices/index-eng.html) motivano la delimitazione del mandato di rilievo.
* **Costo computazionale.** Benchmark isolati su entrambe le geometrie: allocazione all'avvio, inserimento di un ordine ricevuto, riconciliazione e previsione (persistenza/moto) su osservazioni della rotta di giugno. Ripetere i medesimi input, cronometrare CPU del processo e misurare separatamente il picco di allocazioni Python. Riportare anche il picco RSS dell'intero processo, distinguendolo dalla memoria del componente. I risultati riguardano il software sull'host della prova.

Con sette condizioni per blocco e strategia (tre potenze, due durate, due modalità di revisione) sono previste 126 simulazioni supplementari. Nessuna sostituisce una delle 924 missioni.

## Riproduzione e dati

Sono state completate tutte le 126 prove. Le 18 esecuzioni a potenza nominale riproducono, nelle corrispondenti missioni della campagna primaria, il tempo alla copertura sonar completa, il termine della missione e i byte MAC.

Dalla directory `code/simulator`, con il pacchetto del simulatore e le sue dipendenze disponibili, usare i comandi sotto. Servono i campi SWAN delle tre giornate in `results/lab/coastal-fields` e la rotta di calibrazione S1 a 2,4 GHz per ciascun sito in `results/lab/coastal-june-final`. Per ricreare una rotta di giugno usare `python -m usv_sim.coastal --site rainsford --radio 2.4 --policy S1 --probe --output results/lab/coastal-june-final/probe-rainsford-2.4`, sostituendo `rainsford` con `the-narrows` per la seconda area.

```sh
python scripts/run_coastal_supplement.py --lab results/lab --output results/lab/coastal-supplement-20261203 --workers 4
python scripts/profile_coastal.py --pilot results/lab/coastal-june-final --output results/lab/coastal-supplement-20261203/profile.json
python scripts/export_coastal_review.py --supplement results/lab/coastal-supplement-20261203 --report-project ../../../II2202_Final_Report
```

Il [disegno, i risultati per missione, i benchmark e le sette tabelle](../code/simulator/results/coastal/20261203/) affiancano la campagna primaria del 2 dicembre. I log compressi di ogni nuova missione restano nella directory locale di esecuzione sotto `results/lab`. La dashboard include le figure e le tabelle in italiano e inglese anche a motore spento. L'appendice del report usa la copia inglese delle figure.

## Estensione alle 42 giornate

Per la domanda del 27 novembre sulla memoria abbiamo trasferito al costiero la misura della coda proposta da Andrea. Il [riepilogo delle code](../code/simulator/results/coastal/20261203-followup42/queue-memory.csv) deriva dai **420 log primari** delle strategie con radio a 2,4 GHz. Ogni assegnazione locale e ogni prima ricezione aggiungono una passata; il suo avvio la rimuove. I ritentativi dello stesso ordine sono contati una sola volta. Per ogni missione si media sulle due barche e sui campioni a fine secondo, poi sulle 42 date. Il picco è il massimo su una singola barca anche fra campioni. I byte sono una proiezione con ID a 32 bit come nel pacchetto radio. La RAM del processo include altre strutture. Per riprodurre da `code/simulator` usare `python scripts/coastal_queue_review.py results/lab/20261202T213759-2bb38233/campaign queue-memory.csv`.

La verifica è stata estesa ai [420 log a 5 GHz](../code/simulator/results/coastal/20261203-followup42/queue-memory-5GHz.csv) con lo stesso comando, aggiungendo `--profile 5` e usando un file di destinazione separato. Nei 20 gruppi (due aree, due frequenze e cinque strategie con radio) ci sono 42 giornate ciascuno. I picchi a Rainsford coincidono fra le bande. A The Narrows il picco degli identificativi di S4-P è 44 B a 2,4 GHz e 36 B a 5 GHz.

Per il costo della radio, i [tempi di trasmissione e i joule RF](../code/simulator/results/coastal/20261203-energy/radio_energy.csv) usano le prove di potenza del follow-up. Nello scenario con entrambe le radio accese per tutto il rilievo, a potenze costanti e con ricezione e ascolto allo stesso assorbimento, il consumo elettrico della coppia è `2 × P_rx × durata + (P_tx − P_rx) × tempo_TX_totale`. I tempi sono in secondi, le potenze in watt e il risultato in joule. Le correnti del modem Digi della prima campagna si riferiscono a un altro dispositivo. Per la BulletAC restano da caratterizzare le potenze per stato.

Per ciascuna delle 42 date confrontiamo S2, S3, S4-P e S4-T sulle due aree a 2,4 GHz. Alle stesse barche, sugli stessi campi di onda e corrente, applichiamo sette condizioni separate. Il disegno contiene 2.352 missioni. Le date sono le stesse della campagna primaria. Delle 126 prove supplementari precedenti possiamo riutilizzare 90 casi con identici input, modello e log verificati.

| Area | Blackout conclusi sul percorso S1 del 2 giugno | Inizio del primo | Durata breve (25° percentile) | Durata lunga (75° percentile) |
|---|---:|---:|---:|---:|
| Rainsford | 28 | 9 min 10 s | 7 s | 34 s |
| The Narrows | 14 | 7 min 55 s | 9 s | 98 s |

Il modello registra un blackout dopo cinque secondi consecutivi senza scambio riuscito in entrambe le direzioni e lo fa iniziare al primo di quei secondi. Il segnale che precede l'interruzione proviene dalla simulazione di calibrazione. La scelta dei quartili e di un solo istante d'inizio per area appartiene al disegno sperimentale. Le 42 date ampliano il confronto tra condizioni ambientali, mentre le due durate imposte per area restano fisse.

Per la revisione dell'incarico ricostruiamo dai log sonar la prima volta che la rotta a potenza nominale ha osservato almeno metà dei pixel bersaglio. A quell'istante il capofila ritira il settore orientale. Per ogni data e strategia il confronto usa lo stesso istante nelle due modalità di notifica. Il programma verifica che la missione modificata raggiunga davvero la soglia all'istante previsto. Le missioni che terminano prima di ricevere una revisione rimangono nel campione con esposizione nulla. Si conserva anche il numero di passate ritirate ancora da terminare. Il tempo finale in queste prove riguarda il completamento delle passate ancora richieste.

```sh
python scripts/run_coastal_followup42.py --lab results/lab --reuse results/lab/coastal-supplement-20261203 --output results/lab/coastal-followup42-20261203 --workers 8
python scripts/export_coastal_followup42.py results/lab/coastal-followup42-20261203 results/coastal/20261203-followup42
```

Il primo comando può riprendere i casi salvati nella stessa directory. Il secondo verifica l'intera matrice prima di esportare i confronti appaiati per data. Una differenza di tempo negativa indica un vantaggio medio della strategia in esame sul controllo. Il limite comune per un esito incompleto è 450 minuti.
