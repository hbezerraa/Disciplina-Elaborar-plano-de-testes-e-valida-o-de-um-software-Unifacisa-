/*
   Licensed to the Apache Software Foundation (ASF) under one or more
   contributor license agreements.  See the NOTICE file distributed with
   this work for additional information regarding copyright ownership.
   The ASF licenses this file to You under the Apache License, Version 2.0
   (the "License"); you may not use this file except in compliance with
   the License.  You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.
*/
var showControllersOnly = false;
var seriesFilter = "";
var filtersOnlySampleSeries = true;

/*
 * Add header in statistics table to group metrics by category
 * format
 *
 */
function summaryTableHeader(header) {
    var newRow = header.insertRow(-1);
    newRow.className = "tablesorter-no-sort";
    var cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 1;
    cell.innerHTML = "Requests";
    newRow.appendChild(cell);

    cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 3;
    cell.innerHTML = "Executions";
    newRow.appendChild(cell);

    cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 7;
    cell.innerHTML = "Response Times (ms)";
    newRow.appendChild(cell);

    cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 1;
    cell.innerHTML = "Throughput";
    newRow.appendChild(cell);

    cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 2;
    cell.innerHTML = "Network (KB/sec)";
    newRow.appendChild(cell);
}

/*
 * Populates the table identified by id parameter with the specified data and
 * format
 *
 */
function createTable(table, info, formatter, defaultSorts, seriesIndex, headerCreator) {
    var tableRef = table[0];

    // Create header and populate it with data.titles array
    var header = tableRef.createTHead();

    // Call callback is available
    if(headerCreator) {
        headerCreator(header);
    }

    var newRow = header.insertRow(-1);
    for (var index = 0; index < info.titles.length; index++) {
        var cell = document.createElement('th');
        cell.innerHTML = info.titles[index];
        newRow.appendChild(cell);
    }

    var tBody;

    // Create overall body if defined
    if(info.overall){
        tBody = document.createElement('tbody');
        tBody.className = "tablesorter-no-sort";
        tableRef.appendChild(tBody);
        var newRow = tBody.insertRow(-1);
        var data = info.overall.data;
        for(var index=0;index < data.length; index++){
            var cell = newRow.insertCell(-1);
            cell.innerHTML = formatter ? formatter(index, data[index]): data[index];
        }
    }

    // Create regular body
    tBody = document.createElement('tbody');
    tableRef.appendChild(tBody);

    var regexp;
    if(seriesFilter) {
        regexp = new RegExp(seriesFilter, 'i');
    }
    // Populate body with data.items array
    for(var index=0; index < info.items.length; index++){
        var item = info.items[index];
        if((!regexp || filtersOnlySampleSeries && !info.supportsControllersDiscrimination || regexp.test(item.data[seriesIndex]))
                &&
                (!showControllersOnly || !info.supportsControllersDiscrimination || item.isController)){
            if(item.data.length > 0) {
                var newRow = tBody.insertRow(-1);
                for(var col=0; col < item.data.length; col++){
                    var cell = newRow.insertCell(-1);
                    cell.innerHTML = formatter ? formatter(col, item.data[col]) : item.data[col];
                }
            }
        }
    }

    // Add support of columns sort
    table.tablesorter({sortList : defaultSorts});
}

$(document).ready(function() {

    // Customize table sorter default options
    $.extend( $.tablesorter.defaults, {
        theme: 'blue',
        cssInfoBlock: "tablesorter-no-sort",
        widthFixed: true,
        widgets: ['zebra']
    });

    var data = {"OkPercent": 87.76079371054612, "KoPercent": 12.239206289453872};
    var dataset = [
        {
            "label" : "FAIL",
            "data" : data.KoPercent,
            "color" : "#FF6347"
        },
        {
            "label" : "PASS",
            "data" : data.OkPercent,
            "color" : "#9ACD32"
        }];
    $.plot($("#flot-requests-summary"), dataset, {
        series : {
            pie : {
                show : true,
                radius : 1,
                label : {
                    show : true,
                    radius : 3 / 4,
                    formatter : function(label, series) {
                        return '<div style="font-size:8pt;text-align:center;padding:2px;color:white;">'
                            + label
                            + '<br/>'
                            + Math.round10(series.percent, -2)
                            + '%</div>';
                    },
                    background : {
                        opacity : 0.5,
                        color : '#000'
                    }
                }
            }
        },
        legend : {
            show : true
        }
    });

    // Creates APDEX table
    createTable($("#apdexTable"), {"supportsControllersDiscrimination": true, "overall": {"data": [0.7760648925696415, 500, 1500, "Total"], "isController": false}, "titles": ["Apdex", "T (Toleration threshold)", "F (Frustration threshold)", "Label"], "items": [{"data": [0.647104921813072, 500, 1500, "02 Painel inicial"], "isController": false}, {"data": [0.8362444224320468, 500, 1500, "04 Médicos ativos"], "isController": false}, {"data": [0.7986888552697933, 500, 1500, "06 Agenda do dia (RNF03)"], "isController": false}, {"data": [0.778745342295609, 500, 1500, "05 Horários livres (RNF03)"], "isController": false}, {"data": [0.209375, 500, 1500, "01 Login"], "isController": false}, {"data": [0.8330061160972785, 500, 1500, "03 Notificações não lidas"], "isController": false}]}, function(index, item){
        switch(index){
            case 0:
                item = item.toFixed(3);
                break;
            case 1:
            case 2:
                item = formatDuration(item);
                break;
        }
        return item;
    }, [[0, 0]], 3);

    // Create statistics table
    createTable($("#statisticsTable"), {"supportsControllersDiscrimination": true, "overall": {"data": ["Total", 552544, 67627, 12.239206289453872, 1398.4908296895844, 1, 30014, 169.0, 4966.0, 30001.0, 30002.0, 297.2833958520298, 471.33927583345036, 126.5455624587737], "isController": false}, "titles": ["Label", "#Samples", "FAIL", "Error %", "Average", "Min", "Max", "Median", "90th pct", "95th pct", "99th pct", "Transactions/s", "Received", "Sent"], "items": [{"data": ["02 Painel inicial", 111016, 13564, 12.21805865821143, 1654.8029112920697, 2, 30012, 563.5, 2111.9000000000015, 30001.0, 30002.0, 59.83548153074831, 222.98001318077306, 24.638337422737116], "isController": false}, {"data": ["04 Médicos ativos", 110039, 13232, 12.024827561137416, 1212.4202691772912, 2, 30010, 197.0, 556.0, 23797.000000000044, 30002.0, 59.410083392992306, 80.4723412856928, 24.421948523447057], "isController": false}, {"data": ["06 Agenda do dia (RNF03)", 109065, 12889, 11.817723375968459, 1253.7430431394112, 1, 30014, 234.0, 797.0, 24041.250000000055, 30002.0, 58.96887596071445, 112.15894193506746, 25.285658265962795], "isController": false}, {"data": ["05 Horários livres (RNF03)", 109496, 13692, 12.50456637685395, 1264.7926590925701, 2, 30011, 273.0, 819.9000000000015, 23692.65000000002, 30002.0, 59.16141173470297, 35.00401386598965, 27.153966778269247], "isController": false}, {"data": ["01 Login", 2400, 837, 34.875, 14999.061666666672, 60, 30004, 12342.0, 30002.0, 30002.0, 30003.0, 1.4889713751457176, 2.3522494237603224, 0.26144304067962854], "isController": false}, {"data": ["03 Notificações não lidas", 110528, 13413, 12.135386508396062, 1306.2539175593374, 1, 30013, 203.0, 590.0, 30001.0, 30002.0, 59.602624008110375, 20.101132592690956, 25.243227606482368], "isController": false}]}, function(index, item){
        switch(index){
            // Errors pct
            case 3:
                item = item.toFixed(2) + '%';
                break;
            // Mean
            case 4:
            // Mean
            case 7:
            // Median
            case 8:
            // Percentile 1
            case 9:
            // Percentile 2
            case 10:
            // Percentile 3
            case 11:
            // Throughput
            case 12:
            // Kbytes/s
            case 13:
            // Sent Kbytes/s
                item = item.toFixed(2);
                break;
        }
        return item;
    }, [[0, 0]], 0, summaryTableHeader);

    // Create error table
    createTable($("#errorsTable"), {"supportsControllersDiscrimination": false, "titles": ["Type of error", "Number of errors", "% in errors", "% in all samples"], "items": [{"data": ["Non HTTP response code: org.apache.http.NoHttpResponseException/Non HTTP response message: localhost:3000 failed to respond", 208, 0.3075694619013116, 0.03764406092546476], "isController": false}, {"data": ["401/Unauthorized", 53640, 79.31743238647286, 9.707824173278508], "isController": false}, {"data": ["404/Not Found", 722, 1.0676209206382066, 0.13066832686627672], "isController": false}, {"data": ["Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 13057, 19.307377230987623, 2.3630697283836217], "isController": false}]}, function(index, item){
        switch(index){
            case 2:
            case 3:
                item = item.toFixed(2) + '%';
                break;
        }
        return item;
    }, [[1, 1]]);

        // Create top5 errors by sampler
    createTable($("#top5ErrorsBySamplerTable"), {"supportsControllersDiscrimination": false, "overall": {"data": ["Total", 552544, 67627, "401/Unauthorized", 53640, "Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 13057, "404/Not Found", 722, "Non HTTP response code: org.apache.http.NoHttpResponseException/Non HTTP response message: localhost:3000 failed to respond", 208, "", ""], "isController": false}, "titles": ["Sample", "#Samples", "#Errors", "Error", "#Errors", "Error", "#Errors", "Error", "#Errors", "Error", "#Errors", "Error", "#Errors"], "items": [{"data": ["02 Painel inicial", 111016, 13564, "401/Unauthorized", 10798, "Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 2706, "Non HTTP response code: org.apache.http.NoHttpResponseException/Non HTTP response message: localhost:3000 failed to respond", 60, "", "", "", ""], "isController": false}, {"data": ["04 Médicos ativos", 110039, 13232, "401/Unauthorized", 10899, "Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 2289, "Non HTTP response code: org.apache.http.NoHttpResponseException/Non HTTP response message: localhost:3000 failed to respond", 44, "", "", "", ""], "isController": false}, {"data": ["06 Agenda do dia (RNF03)", 109065, 12889, "401/Unauthorized", 10578, "Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 2268, "Non HTTP response code: org.apache.http.NoHttpResponseException/Non HTTP response message: localhost:3000 failed to respond", 43, "", "", "", ""], "isController": false}, {"data": ["05 Horários livres (RNF03)", 109496, 13692, "401/Unauthorized", 10639, "Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 2305, "404/Not Found", 722, "Non HTTP response code: org.apache.http.NoHttpResponseException/Non HTTP response message: localhost:3000 failed to respond", 26, "", ""], "isController": false}, {"data": ["01 Login", 2400, 837, "Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 837, "", "", "", "", "", "", "", ""], "isController": false}, {"data": ["03 Notificações não lidas", 110528, 13413, "401/Unauthorized", 10726, "Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 2652, "Non HTTP response code: org.apache.http.NoHttpResponseException/Non HTTP response message: localhost:3000 failed to respond", 35, "", "", "", ""], "isController": false}]}, function(index, item){
        return item;
    }, [[0, 0]], 0);

});
