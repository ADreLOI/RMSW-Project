# Eseguire il simulatore costiero

La campagna confronta sei strategie su due mappe, due profili radio e 42 date appaiate. Il programma enumera 924 missioni distinte. S1 esegue il piano autonomo una sola volta per area e data. Le cinque strategie che usano il collegamento eseguono ciascuna due missioni, una per profilo radio. Il pilota usa il 2 giugno 2026, una data separata da quelle di valutazione. La dashboard pubblicata continua a usare il simulatore originale. Il simulatore costiero è disponibile nella dashboard locale e dalla riga di comando.

## Campagna su tutte le giornate idonee

Le decisioni sugli esiti, i confronti e i grafici sono raccolte nel [promemoria per l’analisi delle 75 giornate](analisi-campagna-75-giornate.md).

Aprire `Campagna-75-giornate.cmd` nella radice del progetto con Docker Desktop attivo. Il comando usa gli input originali e SWAN 41.51 già presenti in `code/simulator/results/lab/coastal-inputs-20261201`. Su questo PC il preparatore SWAN usa il runtime Python 3.12 già presente e le librerie GIS della preparazione precedente. Docker esegue il calcolo delle passate, le missioni e l’analisi. La prima costruzione dell’immagine GIS può richiedere accesso a Internet. Per riprendere una sessione interrotta usare lo stesso comando.

Su 92 giorni di calendario, 75 contengono una finestra con 24 osservazioni complete della boa. Si conserva una finestra per giorno con la stessa regola sugli orari della campagna precedente. La marea minima di progetto su queste finestre è −1,985 m NAVD88. La preparazione ricalcola entrambe le griglie con quel livello. Per ogni area e data si esegue S1 una volta e ciascuna delle altre cinque strategie su entrambi i profili radio. Si ottengono 1.650 missioni e, dalle rotte S1, 300 valutazioni radio di riferimento. Le 42 giornate già studiate vengono simulate di nuovo sulla stessa geometria delle altre 33. La cartella della nuova campagna è `code/simulator/results/lab/coastal-all75`. A verifica avvenuta, `campaign/report.json` contiene i risultati e `campaign/paired-contrasts.csv` i confronti appaiati per data.

## Pilota locale con Docker

Nella dashboard locale aprire **Mappa del rilievo** per consultare le 22 missioni verificate del 2 giugno, anche con il motore spento su Pages. Scegliere area, radio e strategia. La mappa riproduce le posizioni campionate dal log e la curva mostra copertura globale e interruzioni radio. La tabella riporta separatamente prima copertura integrale e conclusione delle passate. Con il motore connesso, **Simula questo scenario** esegue una nuova missione con la giornata, l’area, la radio e la strategia selezionate, appena il campo d’onda di quella data è disponibile. **Apri la simulazione eseguita** carica il replay verificato. In **Scenario e strategia** si può selezionare la giornata UTC. I livelli **Altezza delle onde** e **Corrente** visualizzano i campi del modello. Il pulsante della campagna invia al motore le 924 missioni quando sono pronti i 42 campi. Alla fine, la sezione **Risultati** legge il report della campagna selezionata. Per rigenerare il file distribuito, da `code/simulator` eseguire `python scripts/export_coastal_pilot.py results/lab/coastal-june-final/full ../webapp/static/coastal-pilot.json`. [Proposta per misure e figure del report](misure-esperimento-costiero.md)

Dalla radice di RMSW-Project, con Docker Desktop attivo, questi comandi PowerShell costruiscono il motore e conservano i risultati sul PC.

```powershell
docker build --target engine -t rmsw-coastal ./code
$lab = (New-Item -ItemType Directory -Force ./code/simulator/results/lab).FullName
docker run --rm --mount "type=bind,source=$lab,target=/results" rmsw-coastal python -m usv_sim.coastal --site the-narrows --policy S1 --link ideal --output /results
```

Per eseguire le prove automatiche nel container usare `python -m unittest discover -s tests -p test_coastal.py -v` come comando dell'immagine. Per un ambiente Python già predisposto è disponibile anche `./code/simulator/scripts/Run-Study.ps1 -Action CoastalPilot`. Il programma stampa il percorso del bundle con il log compresso e il riepilogo.

## Verifiche e campagna

Dalla cartella `code/simulator` questi comandi usano lo stesso pacchetto del container. Una missione singola con `--probe` misura gli avvisi dei due predittori sulla stessa rotta S1. `--link reconnect` introduce un'interruzione controllata al secondo 5 e ripristina il collegamento al secondo 120. `--radio-offset-db -2` o `2` eseguono il controllo di sensibilità sulle rotte di calibrazione.

```text
python -m usv_sim.coastal --list
python -m usv_sim.coastal --site rainsford --policy S1 --radio 5 --probe
python -m usv_sim.coastal --site rainsford --policy S2 --link reconnect --limit 900
python -m usv_sim.coastal_verify results/lab/<bundle>
python -m usv_sim.coastal_campaign --pilot --workers 2 --limit 900 --output results/lab/<nuovo-pilota>
```

La preparazione GIS richiede le dipendenze opzionali `coastal-prep`. I dati compatti di entrambe le mappe, le previsioni di corrente e marea e le serie della boa d'ingresso sono inclusi nel pacchetto. Lo script di preparazione ricostruisce questi input dai file originali con verifica SHA-256. Per produrre i campi d'onda serve l'eseguibile SWAN 41.51. Il preparatore effettua 24 calcoli stazionari per finestra con passo temporale di 20 minuti e passo spaziale di 50 m. Il campo è condiviso fra le due mappe e tutte le strategie della finestra. Per la campagna completa usare i comandi seguenti dopo la calibrazione.

```text
python scripts/prepare_coastal_inputs.py results/lab/coastal-inputs
python scripts/prepare_coastal_waves.py --executable <swan> --terrain results/lab/coastal-inputs/coastal.tif --evaluation --workers 2 --output results/lab/coastal-fields
python -m usv_sim.coastal_campaign --waves results/lab/coastal-fields --workers 2 --output results/lab/<nuova-campagna>
python -m usv_sim.coastal_analysis results/lab/<nuova-campagna>
```

Ripetendo il comando della campagna nella stessa cartella, il programma controlla il manifest e verifica i log delle missioni già riuscite. Le sole missioni con log ricostruibile ricevono il marcatore di completamento. Le statistiche usano ciascuna data come unità del confronto appaiato. I risultati storici del corso restano in `results/core`.

## Come leggere un risultato

Il pacchetto contiene il campo SWAN verificato per il 2 giugno. Nel pilota di quel giorno, a The Narrows, S1 con collegamento ideale completa 208 passate su 243 e copre 28.305 pixel su 29.028 al limite di 27.000 s. S2 con collegamento ideale completa tutte le passate e raggiunge la copertura integrale entro 21.299 s. Le due barche sono punti cinematici con vincoli di navigabilità. La separazione fra gli scafi e le manovre anticollisione richiedono un modello aggiuntivo per interpretazioni operative.

Su cinque istanti coincidenti con osservazioni valide della boa locale SLL-3250, SWAN sottostima l'altezza significativa di 0,040 m in media e sovrastima il periodo dominante di 3,91 s. Il risultato riguarda questa finestra e va considerato nell'interpretare il moto ondoso. I dati della boa si possono confrontare con `python scripts/check_coastal_waves.py usv_sim/coastal_data/20260602T000000Z-swan.npz results/lab/local-buoy.csv`. Per la finestra pilota la sorgente di riferimento è la serie ERDDAP SLL-3250 di giugno 2026 con tempo, latitudine, longitudine, altezza significativa, periodo e direzione dominanti; SHA-256 del CSV `a515e2308604f953080ff647e6eceebbbbe78c31924a24c8587af9f0f16df27a`. [Osservazioni locali](https://data.neracoos.org/erddap/tabledap/SLL-3250.html)

Sulla rotta fissa S1 la soglia pilota tra interruzioni brevi e prolungate è la mediana delle durate osservate degli episodi conclusi. A Rainsford vale 11 s a 2,4 GHz (28 episodi) e 79 s a 5 GHz (11 episodi). A The Narrows vale 28,5 s a 2,4 GHz (14 episodi) e 10 s a 5 GHz (9 episodi). Il 9,2% del tempo a Rainsford e il 28,6% a The Narrows si trova oltre i 500 m misurati nello studio radio di riferimento.

- `passes_finished` conta le passate percorse per intero. `complete` indica che entrambe le barche hanno terminato tutti gli incarichi.
- `covered_pixels / target_pixels` è la frazione di fondale coperta dal sonar. `first_full_area_s` registra il primo istante con copertura integrale. La sovrapposizione può coprire un pixel prima che la barca esegua la passata nominale corrispondente.
- `repeat_observations` conta le osservazioni oltre la prima sullo stesso pixel. `nominal_repeat_observations` calcola la sovrapposizione geometrica delle stesse porzioni di passata alla marea di progetto. Lo scarto include variazioni della larghezza del fascio con la marea e scostamenti dalla rotta.
- `completion_s` vale null al timeout. `restricted_s` include il tempo atteso fino al limite. `host.wall_s` misura i secondi reali impiegati dal processo sulla macchina.
- Il verificatore ricostruisce dal log proprietà degli incarichi, copertura, ripetizioni e blackout. Con un predittore calcola anche avvisi tempestivi, mancati e falsi. Un avviso tempestivo con scorta confermata significa che un ordine attivato dall'avviso ha ricevuto conferma prima del distacco.
- Le impronte dei file sorgente e degli input identificano la versione usata. In un pilota diagnostico con la sola boa d'ingresso il campo `wave_source` riporta `entrance-buoy pilot`. Una missione con onde propagate riporta `SWAN` e l'impronta del campo d'onda.

## Fedeltà dei modelli

### Bilancio elettrico a posteriori

Da `code/simulator`, `python -m usv_sim.battery --help` descrive come elaborare il `report.json` costiero. Il programma richiede il numero di batterie per barca (4 o 6), la frazione di capacità iniziale utilizzabile e le potenze elettriche totali medie in manovra/navigazione e in attesa, in watt. La specifica del costruttore indica 3.500 Wh nominali per batteria. Le potenze di lavoro vanno fornite con una misura o dichiarate come ipotesi di scenario. [Specifiche WAM-V 16](https://oceanpowertechnologies.com/products/unmanned-surface-vehicles/wam-v-16/)

Il CSV riporta le ipotesi, i Wh consumati dall'intera flotta e un intervallo per la barca che richiede più energia. Il report delle missioni conserva il tempo di attesa sommato sulle due barche. L'estremo inferiore corrisponde a un'attesa divisa equamente e quello superiore alla distribuzione più sbilanciata compatibile con la durata della missione. Il bilancio copre il rilievo fino alla fine registrata del job. Trasferimenti esterni all'area, ritorno al porto, scarica elettrochimica e decisioni del controllore a batteria bassa richiedono dati o regole ulteriori.

Per la taratura radio si usano le misure pubbliche di Yamamoto con antenne a 2 m. Il primo percorso in mare stima riflessione e perdita aggiuntiva con una regressione robusta. Il secondo misura l'errore di previsione del segnale entro 500 m. Sul secondo percorso l'errore assoluto medio è 1,62 dB a 2,412 GHz (605 osservazioni) e 1,55 dB a 5,240 GHz (638 osservazioni). La prova riguarda l'RSSI tra stazione a terra e barca in mare aperto. La consegna dei pacchetti, la diffrazione e il trasferimento a due barche nel porto sono ulteriori ipotesi. Si può rigenerare `radio.json` con `python scripts/calibrate_coastal_radio.py results/lab/yamamoto.mat usv_sim/coastal_data/radio.json`. [Misure e programma degli autori](https://github.com/riplaboratory/wireless_benchmarking/tree/2b9d2a574e1f5271e6deb8c5db5301027ae66aaa/MatlabDataProcessing/2019.08.15_Data)

Il moto usa le componenti orizzontali, massa, inerzia e coefficienti di smorzamento nominali del modello WAM-V VRX. Il controllore di rotta, l'accelerazione comandata, il recupero dello scostamento laterale e la risposta orbitale alle onde sono approssimazioni. Sono esclusi rollio, beccheggio, propulsori individuali e moto verticale del sonar. Le passate e i trasferimenti seguono la componente d'acqua connessa della maschera. Ai bordi la guida limita gli scostamenti. [Parametri idrodinamici VRX](https://github.com/osrf/vrx/blob/jazzy/vrx_urdf/wamv_gazebo/urdf/dynamics/wamv_gazebo_dynamics_plugin.xacro) · [Massa e inerzia](https://github.com/osrf/vrx/blob/jazzy/vrx_urdf/wamv_description/urdf/wamv_base.urdf.xacro)

La radio usa il bilancio a due raggi, il rilievo della terra, la diffrazione dell'ostacolo dominante e la tabella BCC MCS0 di ns-3.45. Una transazione CoAP include ordine, risposta, riscontri MAC e ritentativi. Il modello MAC calcola i tempi di scambio in Python, con uno stato di propagazione aggiornato al secondo. Un simulatore ns-3 completo e il firmware proprietario possono dare risultati diversi. S5 usa appuntamenti espliciti che minimizzano l'ultimo arrivo previsto fra punti raggiungibili. Adatta il principio degli incontri intermittenti a un fondale noto. [Tabella ns-3.45](https://github.com/nsnam/ns-3-dev-git/blob/ns-3.45/src/wifi/model/reference/error-rate-tables.cc) · [Protocollo CoAP](https://www.rfc-editor.org/rfc/rfc7252.html) · [Disegno e bibliografia](proposta-esperimento-costiero.md)

Per interpretare il confronto predittivo occorre verificare che sulle rotte comuni si presentino interruzioni con un preavviso utilizzabile. Un collegamento sempre disponibile in un sito è un esito possibile. I confronti con la boa locale e le misure radio devono riportare numero di campioni e distanze osservate.

