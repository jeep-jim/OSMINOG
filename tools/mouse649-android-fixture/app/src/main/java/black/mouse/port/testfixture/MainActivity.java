package black.mouse.port.testfixture;
import android.app.Activity;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

/** A separate native target. No product IPC, service binding, or test hooks. */
public final class MainActivity extends Activity {
    private int count;
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        count = state == null ? 0 : state.getInt("count", 0);
        LinearLayout box = new LinearLayout(this); box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(32,100,32,32); box.setGravity(Gravity.TOP); setContentView(box);
        TextView title = new TextView(this); title.setText("OWNED NATIVE INPUT FIXTURE"); title.setTextSize(18); box.addView(title);
        TextView result = new TextView(this); result.setContentDescription("native-tap-count"); result.setText("TAPS="+count); result.setTextSize(24); box.addView(result);
        Button tap = new Button(this); tap.setText("Native tap target"); tap.setContentDescription("native-tap-target"); tap.setMinHeight(100); box.addView(tap);
        tap.setOnClickListener(v -> { count++; result.setText("TAPS="+count); });
        TextView touchState = new TextView(this); touchState.setContentDescription("native-touch-state"); touchState.setText("PRESSED=0 MOVES=0 X=0 Y=0"); box.addView(touchState);
        TextView touch = new TextView(this); touch.setText("Hold and drag this native view"); touch.setContentDescription("native-touch-target"); touch.setGravity(Gravity.CENTER); touch.setBackgroundColor(0xffd9eadf); box.addView(touch,new LinearLayout.LayoutParams(-1,200));
        final int[] moves={0}; touch.setOnTouchListener((v,event)->{int action=event.getActionMasked(); if(action==MotionEvent.ACTION_DOWN)moves[0]=0; if(action==MotionEvent.ACTION_MOVE)moves[0]++; boolean held=action!=MotionEvent.ACTION_UP&&action!=MotionEvent.ACTION_CANCEL; v.setPressed(held); touchState.setText("PRESSED="+(held?1:0)+" MOVES="+moves[0]+" X="+Math.round(event.getX())+" Y="+Math.round(event.getY())); return true;});
        EditText edit = new EditText(this); edit.setId(1001); edit.setSingleLine(true); edit.setHint("Native Unicode text"); edit.setContentDescription("native-text-target"); edit.setInputType(InputType.TYPE_CLASS_TEXT); box.addView(edit, new LinearLayout.LayoutParams(-1,120));
        EditText password = new EditText(this); password.setId(1002); password.setSingleLine(true); password.setHint("Owned password fixture"); password.setContentDescription("native-password-target"); password.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD); box.addView(password,new LinearLayout.LayoutParams(-1,120));
        Button close = new Button(this); close.setText("Dismiss keyboard"); close.setContentDescription("native-dismiss-keyboard"); box.addView(close); close.setOnClickListener(v -> { getSystemService(android.view.inputmethod.InputMethodManager.class).hideSoftInputFromWindow(edit.getWindowToken(),0); });
    }
    @Override public void onSaveInstanceState(Bundle state) { state.putInt("count",count); super.onSaveInstanceState(state); }
}
