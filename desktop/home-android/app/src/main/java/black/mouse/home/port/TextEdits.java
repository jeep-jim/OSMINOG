package black.mouse.home.port;


/** Unicode edits are calculated locally; existing field text never leaves Android. */
public final class TextEdits {
    public static final int MAX_TEXT=16384;
    public static final class Edit {public final String text;public final int start,end;public final boolean changed;Edit(String text,int start,int end,boolean changed){this.text=text;this.start=start;this.end=end;this.changed=changed;}}
    public static final class Value {
        public final String text;public final int start,end;
        private Value(String text,int start,int end){this.text=text;this.start=start;this.end=end;}
        public boolean matches(Edit expected){return text.equals(expected.text)&&start==expected.start&&end==expected.end;}
    }
    private TextEdits(){}
    /** TextView exposes its hint as accessibility text and omits selection for an empty value. */
    public static Value accessibilityValue(CharSequence text,boolean showingHint,int start,int end){
        String actual=showingHint||text==null?"":text.toString();
        if(actual.isEmpty()&&start==-1&&end==-1)start=end=0;
        return new Value(actual,start,end);
    }
    private static boolean boundary(String text,int at){return at>=0&&at<=text.length()&&!(at>0&&at<text.length()&&Character.isHighSurrogate(text.charAt(at-1))&&Character.isLowSurrogate(text.charAt(at)));}
    private static int previous(String text,int at){return at==0?0:text.offsetByCodePoints(at,-1);}
    private static int next(String text,int at){return at==text.length()?at:text.offsetByCodePoints(at,1);}
    private static int vertical(String text,int at,boolean down){
        int beginning=text.lastIndexOf('\n',Math.max(-1,at-1))+1,column=text.codePointCount(beginning,at);
        if(!down){if(beginning==0)return 0;int end=beginning-1,start=text.lastIndexOf('\n',end-1)+1;return text.offsetByCodePoints(start,Math.min(column,text.codePointCount(start,end)));}
        int end=text.indexOf('\n',at);if(end<0)return text.length();int start=end+1,last=text.indexOf('\n',start);if(last<0)last=text.length();return text.offsetByCodePoints(start,Math.min(column,text.codePointCount(start,last)));
    }
    public static Edit create(String text,int first,int last,String key,String insertion){
        Wire.need(text!=null&&text.length()<=MAX_TEXT&&boundary(text,first)&&boundary(text,last),"Unsupported text selection");
        int start=Math.min(first,last),end=Math.max(first,last);String add=insertion;
        if(add==null){
            switch(key){
                case"backspace":if(start==end)start=previous(text,start);add="";break;
                case"delete":if(start==end)end=next(text,end);add="";break;
                case"left":start=start==end?previous(text,start):start;return new Edit(text,start,start,false);
                case"right":end=start==end?next(text,end):end;return new Edit(text,end,end,false);
                case"up":start=vertical(text,start,false);return new Edit(text,start,start,false);
                case"down":end=vertical(text,end,true);return new Edit(text,end,end,false);
                case"select-all":return new Edit(text,0,text.length(),false);
                case"enter":add="\n";break;
                default:throw new IllegalArgumentException("Unsupported text key");
            }
        }
        Wire.need(add!=null&&Wire.bytes(add).length<=4096,"Input text too large");Wire.json(add);String result=text.substring(0,start)+add+text.substring(end);Wire.need(result.length()<=MAX_TEXT,"Field is too large");int caret=start+add.length();return new Edit(result,caret,caret,!result.equals(text));
    }
}
