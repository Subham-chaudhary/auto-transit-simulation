const T=[['A','ITER (SOA University)','Patia Square'],['B','Airport','KIIT Square'],['C','Bhubaneswar Railway Station','KIIT Square'],['D','Baramunda ISBT','KIIT Square'],['E','Rasulgarh Market','AIIMS'],['F','Bhubaneswar Railway Station','AIIMS'],['G','Cuttack','Khordha']];
module.exports={T,job:(t,h,jn,load,seed,tag)=>({trip:t[0],from:t[1],to:t[2],h,jn,load,seed,...(tag?{tag}:{})})};
