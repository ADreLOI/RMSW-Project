# Consumi delle missioni costiere e rientro

Analisi esplorativa del 3 dicembre 2026. Le 924 missioni primarie comprendono 814 casi con copertura sonar integrale e 110 con copertura parziale. Le strategie seguono le rotte registrate fino alla fine del lavoro o al timeout. Per ciascuna barca aggiungiamo l'energia stimata per arrivare all'ingresso del rilievo e rientrare dal punto finale. La batteria non modifica velocità, assegnazioni o decisioni del simulatore. Una missione con mappa incompleta rimane un insuccesso anche quando avanza energia.

## Dove inizia e dove finisce il viaggio

La proposta costiera aveva già scelto Houghs Neck e l'approdo di Georges Island come accessi. Le barche iniziano il rilievo su due celle in acqua distanti 12 m. Per la tratta esterna usiamo lo stesso raster batimetrico NOAA della campagna, alla marea di progetto di −1,776 m. Sulla griglia a 4 m richiediamo 1,28 m di profondità (pescaggio più un margine uguale al pescaggio) ed erodiamo il bordo di una cella. Selezioniamo la cella raggiungibile più vicina al riferimento e misuriamo il percorso su quattro direzioni. Al termine seguiamo la griglia del rilievo fino alla rispettiva cella d'ingresso, poi la tratta esterna in senso inverso. Si tratta di percorsi modellati. Correnti istantanee durante il trasferimento, manovre di ormeggio, traffico e operazioni sulla banchina esulano dal calcolo.

| Area | Accesso | Tratta di sola andata, barche 1 e 2 | Distanza tra riferimento e ultimo punto d'acqua modellato |
|---|---|---:|---:|
| Rainsford | Houghs Neck | 4.656 e 4.668 m | 25 m |
| The Narrows | Georges Island | 148 e 160 m | 46 m |

## Il significato della riserva

Lee, Phang e Wong (2020) destinano il 20% della batteria al ritorno al punto di lancio quando stimano l'autonomia di un piccolo USV batimetrico. Il precedente riguarda quella piattaforma. La ricerca nei sorgenti e nei PDF delle consegne locali non ha identificato questo articolo come fonte precedentemente citata per la soglia. Per ciascun numero di pacchi confrontiamo tre esiti. [Lee et al., *Small Scale Autonomous Watercraft for Aquatic Mapping*](https://doi.org/10.1063/5.0001371)

1. **Rientro fisicamente compatibile con il budget ipotizzato.** Entrambe le barche raggiungono il punto di recupero con energia residua maggiore o uguale a zero.
2. **Riserva destinata al rientro.** Entrambe hanno almeno il 20% quando termina il rilievo e arrivano al recupero con energia residua maggiore o uguale a zero. Il calcolo verifica che il ritorno sia possibile anche quando richiede più del 20%.
3. **Riserva ancora disponibile al recupero.** Entrambe arrivano al punto di recupero con almeno il 20%. È un criterio più esigente del precedente.

## Motori, elettronica e ipotesi di alimentazione

Usiamo conti separati per propulsione, radio e computer. La configurazione qui valutata dedica alla propulsione 4 o 6 pacchi da 3,5 kWh per barca, inizialmente pieni. Il numero e la capacità nominale provengono dal costruttore. L'assegnazione esclusiva ai motori e i pacchi indipendenti per l'elettronica sono ipotesi sperimentali. Per ogni radio e computer riportiamo i Wh richiesti e la capacità di un eventuale pacco dedicato che consentirebbe un residuo del 20%. Le perdite di conversione, l'invecchiamento e la temperatura richiederebbero altri dati. [Scheda WAM‑V 16](https://oceanpowertechnologies.com/products/unmanned-surface-vehicles/wam-v-16/)

Alla crociera di 4 nodi sull'acqua, la legge di resistenza del simulatore dà una potenza meccanica equivalente di 1,73 kW: $(100v+150v^2)v$, con velocità in m/s. Adottiamo un carico medio di lavoro per navigazione, manovre e trasferimenti. Il rendimento comprende motore e propulsione. Le tre combinazioni sono ipotesi di sensibilità. La velocità di trasferimento è riferita al suolo, mentre il carico equivalente usa la crociera sull'acqua. Non è stato misurato un profilo elettrico WAM‑V per le giornate della campagna.

| Scenario | Rendimento assunto | Motori al lavoro per barca | Motori in attesa | Velocità sui trasferimenti |
|---|---:|---:|---:|---:|
| Basso consumo | 80% | 2,16 kW | 0 W | 5 nodi |
| Centrale | 65% | 2,66 kW | 250 W | 4 nodi |
| Alto consumo | 50% | 3,46 kW | 500 W | 3 nodi |

I log forniscono inizio e fine delle passate per barca. Il totale dei secondi di attesa della flotta permette di verificare la ricostruzione. S5 può muoversi anche fuori da una passata per incontrare l'altra barca. Per S5 conserviamo tutti i modi compatibili di dividere l'attesa totale, con un intervallo sul margine individuale. Il consumo complessivo dei due motori resta determinato sotto ciascuno scenario.

## Quante missioni rientrano nei limiti

Numero di missioni con **mappa completa** che soddisfano la condizione energetica per entrambe le barche. Il denominatore è 924 in ogni colonna. Le stesse missioni sono riesaminate sotto le tre combinazioni di ipotesi.

| Condizione | Basso consumo | Centrale | Alto consumo |
|---|---:|---:|---:|
| 4 pacchi, 20% alla partenza per il ritorno e arrivo possibile | 462 | 420 | 240 |
| 6 pacchi, stesso criterio | 814 | 730 | 462 |
| 4 pacchi, 20% ancora disponibile al recupero | 462 | 380 garantite, altre 14 indeterminate | 0 |
| 6 pacchi, 20% ancora disponibile al recupero | 814 | 692 | 420 |

Nello scenario centrale, considerando soltanto la possibilità di arrivare con carica non negativa, 4 pacchi bastano per tutte le 462 mappe complete di Rainsford e per nessuna delle 352 mappe complete di The Narrows. Con 6 pacchi tutte le 814 rientrano in questo criterio. La differenza fra 814 e 730 mostra quanto incide la richiesta di avere il 20% alla fine del rilievo. Per esempio, a The Narrows con S4‑T a 2,4 GHz, sulle 40 date con mappa completa il deficit mediano della barca più esigente all'arrivo è **2,50 kWh** con 4 pacchi e il margine mediano sale a **4,50 kWh** con 6.

| Strategia | Rainsford, 4 pacchi | Rainsford, 6 pacchi | The Narrows, 4 pacchi | The Narrows, 6 pacchi |
|---|---:|---:|---:|---:|
| S1 partizione fissa | 0 | 42 | 0 | 0 |
| S2 coda corta | 42 | 42 | 0 | 17 |
| S3 coda lunga | 42 | 42 | 0 | 42 |
| S4-P persistenza | 42 | 42 | 0 | 20 |
| S4-T trend | 42 | 42 | 0 | 40 |
| S5 incontro | 42 | 42 | 0 | 0 |

Ogni cella indica le missioni su 42 giornate che completano la mappa, conservano il 20% a fine rilievo e rientrano. Scenario centrale, profilo 2,4 GHz per le politiche con radio. S1 è la stessa rotta indipendente dal profilo e compare una sola volta nell'archivio primario. S1 a The Narrows non completa la mappa in alcuna giornata.

## Radio e computer di bordo

La Ubiquiti BulletAC‑IP67 ha un assorbimento massimo dichiarato di 7 W. Usiamo quel valore come tetto per ora di accensione per barca, inclusi i trasferimenti. Per confrontare l'hardware installato supponiamo la radio accesa anche su S1, che non invia messaggi di coordinamento. Nel caso di radio spenta su S1 si può sottrarre tutta la relativa colonna. Nello scenario centrale la capacità necessaria per alimentare **una** radio al tetto di scheda con il 20% residuo varia da 31,4 a 67,5 Wh. È un dimensionamento al dispositivo. Potenza in idle, in ricezione e in trasmissione e rendimento dell'alimentatore servono per stimare il prelievo effettivo dalla batteria. [Specifiche BulletAC‑IP67](https://techspecs.ui.com/uisp/wireless/bulletac-ip67)

La campagna supplementare completa comprende 2.352 casi. Le 1.008 prove a potenza controllata coprono 42 date, due siti, quattro strategie e tre livelli di potenza. I contatori comprendono tempo in trasmissione, ritentativi e ACK. A 2,4 GHz e 18 dBm, medie per missione per le due radio insieme:

| Area | Persistenza, secondi TX | Trend, secondi TX | Persistenza, joule RF | Trend, joule RF |
|---|---:|---:|---:|---:|
| Rainsford | 2,426 | 2,426 | 0,153 | 0,153 |
| The Narrows | 7,197 | 6,405 | 0,454 | 0,404 |

Queste medie includono tutte le date e riflettono anche le diverse durate di missione. I joule misurano l'uscita RF **simulata** durante il rilievo. Il consumo elettrico del dispositivo comprende anche l'ascolto e la ricezione. [Yamamoto et al., configurazione radio e dati di propagazione](https://doi.org/10.3390/jmse7090290)

Per una scheda accesa su ciascuna barca calcoliamo due scenari alternativi di carico medio, Raspberry Pi 4 a 3,4 W e Jetson Nano a 10 W. Il primo valore è un'ipotesi di carico e il secondo corrisponde a un modo di potenza. I due valori erano già presenti nel progetto. Il preprint inizialmente citato per il Pi risulta ritirato. Usiamo questi parametri solo per sensibilità, senza attribuire loro valore di misura del nostro predittore. Nello scenario centrale, con il 20% residuo, il fabbisogno nominale di **una** batteria dedicata va da 15,2 a 32,8 Wh per il Pi e da 44,8 a 96,4 Wh per il Nano. Il CSV riporta anche le effettive chiamate del predittore nei log. I benchmark del progetto su Rainsford indicano 13,35 µs per chiamata di persistenza e 26,70 µs per il trend sull'host di prova. Per isolare i joule aggiunti dall'algoritmo su ciascuna scheda occorrono una misura della potenza di base e una durante l'esecuzione sul dispositivo. [Stato del preprint](https://arxiv.org/abs/2012.02907) · [Confronto sperimentale di schede e modi di potenza](https://www.mdpi.com/1996-1073/16/18/6677)

## Confronto complessivo

Somma per le due barche di propulsione, radio al tetto di scheda e scheda Pi nello scenario centrale, inclusi andata e ritorno. Il sonar e gli altri servizi di bordo richiedono un profilo elettrico ulteriore. Le medie si riferiscono alle **stesse date** in cui tutte le cinque strategie che comunicano raggiungono la copertura integrale a 2,4 GHz. Nessun filtro sul consumo è applicato al confronto.

| Area | Date comuni | S2 | S3 | S4-P | S4-T | S5 |
|---|---:|---:|---:|---:|---:|---:|
| Rainsford | 42 | 19,17 kWh | 19,46 kWh | 19,17 kWh | 19,17 kWh | 22,34 kWh |
| The Narrows | 17 | 33,06 kWh | 32,83 kWh | 33,06 kWh | 32,96 kWh | 38,42 kWh |

S1 a Rainsford richiede in media 27,40 kWh sulle stesse 42 date. A The Narrows il confronto con S1 a mappa completa sarebbe privo di osservazioni. La differenza fra S3 e S4-T sulle 17 date comuni è circa 0,13 kWh per flotta. È piccola rispetto all'incertezza sul carico dei motori. Gli esiti delle 42 date e la sensibilità ai parametri restano essenziali per interpretare la graduatoria.

## Dati e riproduzione

I [risultati per missione](../code/simulator/results/coastal/20261203-energy/mission_energy.csv) hanno una riga per missione e scenario. Gli indici 0 e 1 identificano le barche. Le colonne `motor` indicano Wh di propulsione, `physical_margin` il margine nominale all'arrivo sulla barca più esigente, `before_return` il margine individuale rispetto al 20% prima del rientro e `margin4/6` il margine sulla barca più esigente rispetto al 20% all'arrivo. Un margine negativo indica il deficit in Wh. `return_budget` verifica il criterio del 20% al termine del rilievo più l'arrivo possibile. `sum_pi_wh` e `sum_nano_wh` sono alternative per la flotta. Le [differenze appaiate](../code/simulator/results/coastal/20261203-energy/paired_energy.csv) confrontano ogni strategia con S2 sulle date completate da entrambe, per sito e frequenza. I [risultati radio](../code/simulator/results/coastal/20261203-energy/radio_energy.csv) includono 12, 15 e 18 dBm. I [riferimenti geografici](../code/simulator/results/coastal/20261203-energy/access.json) contengono le coordinate di accesso e recupero.

Dalla cartella `code/simulator`, con la batimetria e i bundle archiviati:

```sh
python scripts/coastal_energy_access.py results/lab/coastal-inputs-20261201/coastal.tif > access.json
python scripts/coastal_energy_review.py results/lab/20261202T213759-2bb38233/campaign results/lab/energy-reproduction --access access.json --followup results/coastal/20261203-followup42/followup.json
```
