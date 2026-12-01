/**
 * Built-in Sample Dataset (94 Personnel + 2025-08-17 Official Roster)
 * Enables instant 1-click demo seeding without requiring an Excel upload first.
 */

import { parseEmpDataRows, parseMainSheetRows } from "./excel-importer.js";

const SAMPLE_EMP_CSV = `Sr No|Full Name|Designation|Designation_Short|Gender|First Name|Middle Name|Last Name|Buckle No|Mobile No|Leave From Date|Leave To Date|Leave Type|Weekly Off
1|Kanhaiyalal Pundlik Shinde|Police Inspector|P. I.|M|Kanhaiyalal|Pundlik|Shinde||8850019100||||
2|Rohidas Haribhau Gawari|Assistant Police Inspector|A. P. I.|M|Rohidas|Haribhau|Gawari||8788626924|||Sick Report|
3|Mallinath Dashrath Doke|Assistant Police Inspector|A. P. I.|M|Mallinath|Dashrath|Doke||9604002912||||
4|Tejaswini Gaikwad|Assistant Police Inspector|A. P. I.|F|Tejaswini||Gaikwad||9850996813||||
5|Gorakh Nivrutti Karde|Police Sub Inspector|P. S. I.|M|Gorakh|Nivrutti|Karde||7715025285||||
6|Anil Mugutrao Deshmukh|Police Sub Inspector|P. S. I.|M|Anil|Mugutrao|Deshmukh||9821631067||||
7|Manohar Dnyandev Patil|Police Sub Inspector|P. S. I.|M|Manohar|Dnyandev|Patil||9821924745||||
8|Prafulchand Rajaram Patil|Police Sub Inspector|P. S. I.|M|Prafulchand|Rajaram|Patil||9821525495||||
9|Dnyanoba Vyankat Phad|Police Sub Inspector|P. S. I.|M|Dnyanoba|Vyankat|Phad||8108000848||||
10|Sanjay Dinkar Ghadge|Assistant Sub Inspector|A. S. I.|M|Sanjay|Dinkar|Ghadge|32512|9870537654||||Sunday
11|Shivaji Bapu Jondhale|Assistant Sub Inspector|A. S. I.|M|Shivaji|Bapu|Jondhale|33101|9321570585||||
12|Balaji Sahdev Kamble|Police Head Constable|H. C.|M|Balaji|Sahdev|Kamble|5205|9821557311||||
13|Ravindra Vishnu Pawar|Police Head Constable|H. C.|M|Ravindra|Vishnu|Pawar|11327|9619545291||||
14|Manohar Sadashiv Patil|Police Head Constable|H. C.|M|Manohar|Sadashiv|Patil|961153|9870129895||||Sunday
15|Vijay Baban Bhilare|Police Head Constable|H. C.|M|Vijay|Baban|Bhilare|970542|8108767624||||
16|Narendra Chandrakant Pansare|Police Head Constable|H. C.|M|Narendra|Chandrakant|Pansare|980396|7977023256||||
17|Murlidhar Laxman Gawali|Police Head Constable|H. C.|M|Murlidhar|Laxman|Gawali|990056|8424071717|2025-08-11||Absent|
18|Madhukar Bhika Dhumase|Police Head Constable|H. C.|M|Madhukar|Bhika|Dhumase|990372|9594073372|2025-08-17|2025-08-17|Casual Leave|
19|Santosh Ramnarayan Roy|Police Head Constable|H. C.|M|Santosh|Ramnarayan|Roy|00181|7977643268||||
20|Macchindra Krushna Vasawe|Police Head Constable|H. C.|M|Macchindra|Krushna|Vasawe|01174|9870470772||||
21|Dipak Changdev Nande|Police Head Constable|H. C.|M|Dipak|Changdev|Nande|01216|9821223920||||Sunday
22|Narendra Karansingh Palwi|Police Head Constable|H. C.|M|Narendra|Karansingh|Palwi|030200|8779466544||||
23|Dipak Bapu Patil|Police Head Constable|H. C.|M|Dipak|Bapu|Patil|030535|9137179525|2025-08-09|2025-08-18|Earned Leave|
24|Vishwas Ramchandra Bandgar|Police Head Constable|H. C.|M|Vishwas|Ramchandra|Bandgar|040051|9870337905||||
25|Rajendra Mithu Rathod|Police Head Constable|H. C.|M|Rajendra|Mithu|Rathod|040115|8104031892||||
26|Ganpat Laxman Karulkar|Police Head Constable|H. C.|M|Ganpat|Laxman|Karulkar|041302|9773357870||||
27|Rajendra Keshav Kurhade|Police Head Constable|H. C.|M|Rajendra|Keshav|Kurhade|050181|9004014767||||Sunday
28|Vikas Vasant Rathod|Police Head Constable|H. C.|M|Vikas|Vasant|Rathod|050909|9967912825||||
29|Shashikant Bhaskar Patil|Police Head Constable|H. C.|M|Shashikant|Bhaskar|Patil|060724|7977497467||||Sunday
30|Nanasaheb Abhiman Narawade|Police Head Constable|H. C.|M|Nanasaheb|Abhiman|Narawade|070389|8097090389||||Sunday
31|Shekhar Arjun Sable|Police Head Constable|H. C.|M|Shekhar|Arjun|Sable|080745|7506957651||||
32|Deepa Sangram Patil|Police Head Constable|W. H. C.|F|Deepa|Sangram|Patil|040942|9321602699||||Sunday
33|Samita Rushikesh Patil|Police Head Constable|W. H. C.|F|Samita|Rushikesh|Patil|081096|9821676765||||
34|Anup Daulat Ankush|Police Constable|P. C.|M|Anup|Daulat|Ankush|080149|8369755518||||
35|Ganesh Baburao Pote|Police Constable|P. C.|M|Ganesh|Baburao|Pote|080456|8689958613||||
36|Santosh Ashok Gurav|Police Constable|P. C.|M|Santosh|Ashok|Gurav|080539|8108534404||||
37|Vijay Manya Walwi|Police Constable|P. C.|M|Vijay|Manya|Walwi|081071|8080898950||||Sunday
38|Nayan Raghunath Patil|Police Constable|P. C.|M|Nayan|Raghunath|Patil|091582|7045361045||||
39|Mahendra Maruti Bhalachim|Police Constable|P. C.|M|Mahendra|Maruti|Bhalachim|091750|9082118072||||Sunday
40|Chandsaab Dastageer Jamadar|Police Constable|P. C.|M|Chandsaab|Dastageer|Jamadar|092557|8369778867||||
41|Bhushan Vishnu Bhosale|Police Constable|P. C.|M|Bhushan|Vishnu|Bhosale|093189|9594929351||||
42|Parsharam Rajaram Naik|Police Constable|P. C.|M|Parsharam|Rajaram|Naik|093296|9372589046||||
43|Sitaram Pandurang Khune|Police Constable|P. C.|M|Sitaram|Pandurang|Khune|093499|9137361756||||
44|Pramod Arjun Raut|Police Constable|P. C.|M|Pramod|Arjun|Raut|110132|9653159489||||
45|Pradip Uttamrao Telgote|Police Constable|P. C.|M|Pradip|Uttamrao|Telgote|110210|9326887987||||Sunday
46|Pravin Gurunath Adhikari|Police Constable|P. C.|M|Pravin|Gurunath|Adhikari|110636|9130685729|2025-08-17|2025-08-17|Casual Leave|
47|Yogesh Balkrishna Yadav|Police Constable|P. C.|M|Yogesh|Balkrishna|Yadav|110899|9970195762||||
48|Ganesh Dagu Gaikwad|Police Constable|P. C.|M|Ganesh|Dagu|Gaikwad|111102|8879606707||||
49|Sachin Bhanudas Survase|Police Constable|P. C.|M|Sachin|Bhanudas|Survase|111363|8976350100||||Sunday
50|Balu Malhari Avhad|Police Constable|P. C.|M|Balu|Malhari|Avhad|111444|9822504790||||
51|Vinayak Balu Rathod|Police Constable|P. C.|M|Vinayak|Balu|Rathod|111476|8425855038|||Suspend|
52|Manoj Mohan Patil|Police Constable|P. C.|M|Manoj|Mohan|Patil|111598|7977079698||||
53|Sunil Jejiram Gawith|Police Constable|P. C.|M|Sunil|Jejiram|Gawith|111868|8451877782||||
54|Samadhan Ramnath Sanap|Police Constable|P. C.|M|Samadhan|Ramnath|Sanap|112956|9082478811||||
55|Ravindra Ashok Sonawne|Police Constable|P. C.|M|Ravindra|Ashok|Sonawne|113089|9767303259||||
56|Dipesh Dattatray Kadam|Police Constable|P. C.|M|Dipesh|Dattatray|Kadam|113162|7045264379||||
57|Sanjay Jaggannath Johare|Police Constable|P. C.|M|Sanjay|Jaggannath|Johare|140215|8828102040|2025-08-17|2025-08-17|Casual Leave|
58|Arun Malhari Kenge|Police Constable|P. C.|M|Arun|Malhari|Kenge|140318|9076024375||||
59|Sushant Vishwas Kale|Police Constable|P. C.|M|Sushant|Vishwas|Kale|140342|9167165143||||Sunday
60|Sachin Sadashiv Patil|Police Constable|P. C.|M|Sachin|Sadashiv|Patil|141284|8600886892||||
61|Chandrakant Pramod Shirsath|Police Constable|P. C.|M|Chandrakant|Pramod|Shirsath|141307|8424062019||||
62|Samadhan Bhimrao Jadhav|Police Constable|P. C.|M|Samadhan|Bhimrao|Jadhav|141411|9594752556||||
63|Raju Pandurang Gaare|Police Constable|P. C.|M|Raju|Pandurang|Gaare|141634|9326390570||||
64|Rohit Uttam Mane|Police Constable|P. C.|M|Rohit|Uttam|Mane|150571|9834656504||||
65|Ravindra Subhash Shingale|Police Constable|P. C.|M|Ravindra|Subhash|Shingale|150646|9766815533||||
66|Anil Madhavrao Bhosale|Police Constable|P. C.|M|Anil|Madhavrao|Bhosale|150881|9765215287||||
67|Dyaneshwar Pandurang Bhong|Police Constable|P. C.|M|Dyaneshwar|Pandurang|Bhong|170089|8975055167||||
68|Karan Laxman Rasal|Police Constable|P. C.|M|Karan|Laxman|Rasal|170101|9763277680||||Sunday
69|Vikas Gangaram Chouhan|Police Constable|P. C.|M|Vikas|Gangaram|Chouhan|170249|9137048099||||
70|Rahul Rajaram Aalsul|Police Constable|P. C.|M|Rahul|Rajaram|Aalsul|170258|7083349494||||
71|Kishor Balasaheb Dahiphale|Police Constable|P. C.|M|Kishor|Balasaheb|Dahiphale|170299|8108447106||||
72|Keshav Ramnath Rahere|Police Constable|P. C.|M|Keshav|Ramnath|Rahere|170349|9146186221||||
73|Vijay Ashok Gholake|Police Constable|P. C.|M|Vijay|Ashok|Gholake|170505|8805555331||||
74|Prashant Vinayak Phulsundar|Police Constable|P. C.|M|Prashant|Vinayak|Phulsundar|171013|7620821744||||
75|Rohidas Dashrath Kharude|Police Constable|P. C.|M|Rohidas|Dashrath|Kharude|171901|9766080842||||
76|Urmila Savata Gaikwad|Police Constable|W. P. C.|F|Urmila|Savata|Gaikwad|091508|9970702212||||Sunday
77|Supriya Bhaskar Kale|Police Constable|W. P. C.|F|Supriya|Bhaskar|Kale|112043|8425058511|2025-08-17|2025-08-17|Casual Leave|
78|Sunita Sanjay Gawade|Police Constable|W. P. C.|F|Sunita|Sanjay|Gawade|112137|8779071083||||
79|Sonali Manikrao Warpe|Police Constable|W. P. C.|F|Sonali|Manikrao|Warpe|112490|8424055572||||Sunday
80|Vishala Yogesh Punde|Police Constable|W. P. C.|F|Vishala|Yogesh|Punde|112515|8424039295||||
81|Arti Aakash Gaikar|Police Constable|W. P. C.|F|Arti|Aakash|Gaikar|112796|9082571727||||
82|Swati Balu Kadam|Police Constable|W. P. C.|F|Swati|Balu|Kadam|113279|8380839480||||
83|Ashwini Popat Deshmukh|Police Constable|W. P. C.|F|Ashwini|Popat|Deshmukh|113679|8010269089||||
84|Shweta Mahesh Madhwi|Police Constable|W. P. C.|F|Shweta|Mahesh|Madhwi|141227|9028240172||||Sunday
85|Vanita Hari Tarware|Police Constable|W. P. C.|F|Vanita|Hari|Tarware|142117|9359823941||||
86|Sonali|Police Constable|W. P. C.|F|Sonali|Rajendra|Awari|150348|7738283752||||Sunday
87|Ashiwini Khandu Borade|Police Constable|W. P. C.|F|Ashiwini|Khandu|Borade|150947|7718061493||||Sunday
88|Sunita Vitthal Yewale|Police Constable|W. P. C.|F|Sunita|Vitthal|Yewale|151512|9082744570|||Maternity Leave|
89|Prashant Pochiram Punmalikar|Police Constable|P. C.|M|Prashant|Pochiram|Punmalikar|150724|8452090609|2025-08-14|2025-08-24|Earned Leave|
90|Vijay Maruti Aazbe|Police Constable|P. C.|M|Vijay|Maruti|Aazbe|150986|7972943643||||
91|Vitthal Ghuge|Police Constable|P. C.|M|Vitthal||Ghuge|141644|9689225246||||Sunday
92|Ganesh Damakle|Police Constable|P. C.|M|Ganesh||Damakle|150660|9579438633|2025-08-16|2025-08-30|Earned Leave|
93|Ingle|Police Constable Driver|P. C. D|M|||Ingle|140334|9082550632||||
94|Banate|Police Constable Driver|P. C. D|M|||Banate|190616|7387689347||||`;

const SAMPLE_ROSTER_ROWS = [
  ["Sr No.", "Date", "2025-08-17", "Sunday"],
  ["", "First Shift Duty", "Duty Place", "Second Shift Duty"],
  ["1", "P. C. / 141307 / Shirsath / 8424062019", "Gadkari Junction", "H. C. / 040051 / Bandgar / 9870337905"],
  ["", "P. C. / 093189 / Bhosale / 9594929351", "", "P. C. / 111868 / Gawith / 8451877782"],
  ["", "P. C. / 170299 / Dahiphale / 8108447106", "", ""],
  ["2", "H. C. / 5205 / Kamble / 9821557311", "Kotwal Garden", "H. C. / 11327 / Pawar / 9619545291"],
  ["", "P. C. / 170089 / Bhong / 8975055167", "", "P. C. / 170505 / Gholake / 8805555331"],
  ["", "H. C. / 01174 / Vasawe / 9870470772", "", ""],
  ["3", "W. P. C. / 112137 / Gawade / 8779071083", "Bal Mohan School", "P. C. / 110899 / Yadav / 9970195762"],
  ["4", "P. C. / 170258 / Aalsul / 7083349494", "Tilak Bridge", "P. C. / 110132 / Raut / 9653159489"],
  ["", "", "", ""],
  ["5", "P. C. / 093499 / Khune / 9137361756", "Girgaon Panche Depot", "P. C. / 170249 / Chouhan / 9137048099"],
  ["", "", "", ""],
  ["6", "H. C. / 030200 / Palwi / 8779466544", "Panheri Signal", "H. C. / 041302 / Karulkar / 9773357870"],
  ["", "P. C. / 171901 / Kharude / 9766080842", "", "P. C. / 093296 / Naik / 9372589046"],
  ["7", "H. C. / 050909 / Rathod / 9967912825", "Hanuman Mandir", "P. C. / 111102 / Gaikwad / 8879606707"],
  ["", "W. P. C. / 113679 / Deshmukh / 8010269089", "", "W. P. C. / 112515 / Punde / 8424039295"],
  ["8", "P. C. / 141284 / Patil / 8600886892", "Kabutarkhana", "P. C. / 170349 / Rahere / 9146186221"],
  ["9", "P. C. / 140318 / Kenge / 9076024375", "Gopinath Chauhan Chowk", "W. P. C. / 112796 / Gaikar / 9082571727"],
  ["10", "", "Tata Showroom / Desai Marg / Ahuja Tower", ""],
  ["", "", "", ""],
  ["11", "W. H. C. / 081096 / Patil / 9821676765", "Shri Siddhivinayak Mandir", "W. P. C. / 142117 / Tarware / 9359823941"],
  ["", "P. C. / 141634 / Gaare / 9326390570", "", "P. C. / 080539 / Gurav / 8108534404"],
  ["", "", "", ""],
  ["12", "", "Keshavsuth Bridge", ""],
  ["", "", "", ""],
  ["13", "H. C. / 970542 / Bhilare / 8108767624", "Elphinstone Junction", "P. C. / 080456 / Pote / 8689958613"],
  ["", "P. C. / 111444 / Avhad / 9822504790", "", "P. C. / 112956 / Sanap / 9082478811"],
  ["", "", "", ""],
  ["14", "P. C. / 141411 / Jadhav / 9594752556", "Wireless Operator", "P. C. / 113162 / Kadam / 7045264379"],
  ["15", "A. S. I. / 33101 / Jondhale / 9321570585", "COR / Bewaras", ""],
  ["16", "P. C. D / 140334 / Ingle / 9082550632", "Motor Vehicle Driver", "P. C. D / 190616 / Banate / 7387689347"],
  ["17", "P. C. / 081071 / Walwi / 8080898950", "Office Writer", "W. P. C. / 141227 / Madhwi / 9028240172"],
  ["18", "H. C. / 961153 / Patil / 9870129895", "Prabhari Head Constable", ""],
  ["19", "P. C. / 110210 / Telgote / 9326887987", "Khatla Court", ""],
  ["20", "W. P. C. / 150947 / Borade / 7718061493", "Special Karwai", ""],
  ["", "", "", ""],
  ["", "", "", ""],
  ["21", "", "Bandobasth", ""],
  ["", "", "", ""],
  ["", "", "", ""],
  ["22", "W. P. C. / 113279 / Kadam / 8380839480", "Byculla Training", "P. C. / 092557 / Jamadar / 8369778867"],
  ["", "", "", "P. C. / 171013 / Phulsundar / 7620821744"],
  ["Sr No.", "Rider Duty (One Rider, One Vehicle)", "", ""],
  ["1", "P. C. / 150571 / Mane / 9834656504", "Sawarkar Road / Appasaheb Marathe", "P. C. / 113089 / Sonawne / 9767303259"],
  ["2", "P. C. / 150881 / Bhosale / 9765215287", "Gokhale Marg / S. K. Bhole Marg", "P. C. / 091582 / Patil / 7045361045"],
  ["3", "", "Bhawani Shankar Marg / N. C. Kelkar Marg", ""],
  ["4", "P. C. / 150986 / Aazbe / 7972943643", "Senapati Bapat Marg", "P. C. / 080149 / Ankush / 8369755518"],
  ["Sr No.", "Crane Duty", "", ""],
  ["1", "Two Wheeler Crane (VIPL)", "H. C. / 980396 / Pansare / 7977023256", "N. C. Kelkar Marg"],
  ["2", "Four Wheeler Crane (VIPL)", "H. C. / 00181 / Roy / 7977643268", "Bhawani Shankar Marg"],
  ["Sr No.", "Night Duty Staff", "", ""],
  ["1", "H. C. / 080745 / Sable / 7506957651", "", ""],
  ["2", "P. C. / 111598 / Patil / 7977079698", "", ""],
  ["3", "P. C. / 150646 / Shingale / 9766815533", "", ""]
];

export function buildSampleSeedData(config) {
  const rows = SAMPLE_EMP_CSV.trim().split("\n").map((line) => line.split("|"));
  const employees = parseEmpDataRows(rows);
  const roster = parseMainSheetRows(SAMPLE_ROSTER_ROWS, employees, config);
  return { employees, roster };
}
