# endings.json house style: objects whose values are all scalars/short lists go on one line.
import json,sys
def dump(v, ind=0):
    sp='  '*ind
    if isinstance(v,dict):
        if all(not isinstance(x,(dict,list)) or (isinstance(x,list) and all(not isinstance(y,(dict,list)) for y in x)) for x in v.values()) and ind>0:
            return '{ '+', '.join(json.dumps(k)+': '+json.dumps(x,ensure_ascii=False) for k,x in v.items())+' }'
        return '{\n'+',\n'.join(sp+'  '+json.dumps(k)+': '+dump(x,ind+1) for k,x in v.items())+'\n'+sp+'}'
    if isinstance(v,list):
        if all(not isinstance(x,(dict,list)) for x in v): return json.dumps(v,ensure_ascii=False)
        return '[\n'+',\n'.join(sp+'  '+dump(x,ind+1) for x in v)+'\n'+sp+']'
    return json.dumps(v,ensure_ascii=False)
p=sys.argv[1]; d=json.load(open(p)); open(p,'w').write(dump(d)+'\n')
