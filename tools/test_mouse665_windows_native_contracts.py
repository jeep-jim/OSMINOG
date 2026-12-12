import base64
import copy
import functools
import hashlib
import os
import shutil
import subprocess
import importlib.util
import inspect
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


# This unmodified row is from the original failed Source27 receipt, commit
# c552613c95de0a238cba5d577fae4967177ae78a, mouse-643-polish.json
# (17,440 bytes; SHA256 40cee31253b60019e60bd1183ed100315629af7673b38a9b53941909bf825cef).
# New renderer/opacity/titleWeight fields below are explicit unit fixture inputs,
# never additions to that original evidence or a claim of native acceptance.
SOURCE27_POLISH_CHROME = json.loads(r'''{"theme":"light","appearance":{"paneMode":"rounded","whiteTone":55,"surfaces":{"light":{"top":{"mode":"solid","color":"#EACB92","endColor":"#EACB92","angle":0,"opacity":100}},"dark":{"top":{"mode":"solid","color":"#1D4B5C","endColor":"#1D4B5C","angle":0,"opacity":100}}}},"platform":"win32","mode":"rounded","rootPanel":"#ffffff","rootText":"#172033","toolbar":{"bounds":{"x":0,"y":0,"width":1200,"height":40},"background":"rgb(234, 203, 146)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"drag","outline":"3px"},"workspace":{"bounds":{"x":0,"y":40,"width":1200,"height":752},"background":"rgb(216, 216, 216)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"none","outline":"3px"},"traffic":[{"action":"minimize","bounds":{"x":1077,"y":4,"width":40,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px"},{"action":"zoom","bounds":{"x":1117,"y":4,"width":40,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px"},{"action":"quit","bounds":{"x":1157,"y":4,"width":40,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px"}],"tabs":[{"id":"8259650f-61b7-43ef-ba3b-a3762f8fafbb","active":true,"title":"Mouse631 page 0","text":"Mouse631 page 0","tooltip":"Mouse631 page 0","buttons":[{"bounds":{"x":37,"y":4,"width":20,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["7px","7px","7px","7px"],"appRegion":"no-drag","outline":"3px"},{"bounds":{"x":66,"y":12,"width":16,"height":16},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px"},{"bounds":{"x":86,"y":4,"width":186,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["7px","7px","7px","7px"],"appRegion":"no-drag","outline":"3px"},{"bounds":{"x":0,"y":0,"width":0,"height":0},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["6px","6px","6px","6px"],"appRegion":"no-drag","outline":"3px"}],"bounds":{"x":42,"y":4,"width":230,"height":32},"background":"rgba(0, 0, 0, 0)","image":"linear-gradient(in srgb, color(srgb 0.818039 0.825098 0.84) calc(100% - 8px), rgba(0, 0, 0, 0) calc(100% - 1px))","color":"rgb(23, 32, 51)","radii":["9px","9px","9px","9px"],"appRegion":"no-drag","outline":"3px"},{"id":"49ca194a-8af6-4b76-9e07-ed10def6e2f2","active":false,"title":"Mouse631 page 1","text":"Mouse631 page 1","tooltip":"Mouse631 page 1","buttons":[{"bounds":{"x":268,"y":4,"width":20,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["7px","7px","7px","7px"],"appRegion":"no-drag","outline":"3px"},{"bounds":{"x":297,"y":12,"width":16,"height":16},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px"},{"bounds":{"x":317,"y":4,"width":186,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["7px","7px","7px","7px"],"appRegion":"no-drag","outline":"3px"},{"bounds":{"x":0,"y":0,"width":0,"height":0},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["6px","6px","6px","6px"],"appRegion":"no-drag","outline":"3px"}],"bounds":{"x":273,"y":4,"width":230,"height":32},"background":"rgba(248, 250, 255, 0.96)","image":"none","color":"rgb(23, 32, 51)","radii":["9px","9px","9px","9px"],"appRegion":"no-drag","outline":"3px"}],"flowCount":0,"panes":[{"id":"p1","tab":"8259650f-61b7-43ef-ba3b-a3762f8fafbb","bounds":{"x":0,"y":46,"width":597,"height":740},"background":"rgb(216, 216, 216)","image":"none","color":"rgb(23, 32, 51)","radii":["12px","12px","12px","12px"],"appRegion":"none","outline":"3px"},{"id":"p2","tab":"49ca194a-8af6-4b76-9e07-ed10def6e2f2","bounds":{"x":603,"y":46,"width":597,"height":740},"background":"rgb(216, 216, 216)","image":"none","color":"rgb(23, 32, 51)","radii":["12px","12px","12px","12px"],"appRegion":"none","outline":"3px"}],"dividers":[{"path":"","axis":"x","guide":{"width":"2px","height":"auto","left":"50%","top":"min(12px, 20%)","transform":"none","borderRadius":"0px"},"bounds":{"x":597,"y":46,"width":6,"height":740},"background":"rgb(216, 216, 216)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"none","outline":"3px"}],"slots":{"p1":"8259650f-61b7-43ef-ba3b-a3762f8fafbb","p2":"49ca194a-8af6-4b76-9e07-ed10def6e2f2"},"tree":{"axis":"x","ratio":0.5,"a":{"id":"p1"},"b":{"id":"p2"}}}''')


# Exact pre-fix65 function from reader SHA256 a5a4c197e35789e9ef6bfc1e227b2b8e7f6cf345461b31c91bc14a063407afe3.
# This frozen counterexample is executed only to demonstrate its refusal.
OLD_WINDOWS65_ACTIVE_TAB_PAINT = "def windows_active_tab_paint(value, active):\n    # mac-workspace-polish.css owns this exact non-glass Win64 paint. Chromium\n    # serializes color-mix in sRGB; the six-decimal serialization error is at\n    # most 0.5e-6 per normalized channel, independently of native pixel limits.\n    need(value.get('renderer') == {'platform': 'win32', 'version': '6.0.65'},\n         'current active tab has no matching actual renderer identity')\n    need(active.get('background') == 'rgba(0, 0, 0, 0)' and active.get('opacity') == '1'\n         and active.get('titleWeight') == '600', 'current active tab base, opacity or title weight differs')\n    panel, ink = rgb(value.get('rootPanel')), rgb(value.get('rootText'))\n    need(all(0 <= channel <= 255 for color in (panel, ink) for channel in color)\n         and rgb(active.get('color')) == ink, 'current active tab no longer uses the root theme ink')\n    channel = r'(0(?:\\.\\d+)?|1(?:\\.0+)?)'\n    match = re.fullmatch(\n        r'linear-gradient\\((?:180deg )?in srgb, color\\(srgb ' + channel + r' ' + channel + r' ' + channel\n        + r'\\) calc\\(100% - 8px\\), rgba\\(0, 0, 0, 0\\) calc\\(100% - 1px\\)\\)', active.get('image') or '')\n    need(match is not None, 'current active tab does not have its exact two-stop downward sRGB fade')\n    observed = tuple(float(value) for value in match.groups())\n    expected = tuple((4 * a + b) / (5 * 255) for a, b in zip(panel, ink))\n    need(all(abs(a - b) <= .000000500001 for a, b in zip(observed, expected)),\n         'current active tab surface is not the root panel/text 80/20 mix')\n"
OLD_WINDOWS65_ACTIVE_TAB_PAINT_SHA256 = 'dbc22d443c9b8a16e9f0bf329182603845581502821dc25e5dcc70311c593c22'

# Unmodified chrome states from original Windows Source21 c94655db, run
# 48439955853/1, mouse65-native/retained/mouse-643-polish.json (496460 bytes,
# SHA256 09846308ae06ab29990a1dd1a70ba63636596e7c19a6ade3b84b70d298fde847).
# The whole execution remains FAILURE. Replaying these rows tests this reader
# boundary only; it does not manufacture a successful native receipt.
SOURCE21_POLISH_CHROME_JSON = r'''[{"renderer":{"platform":"win32","version":"6.0.65"},"paintContext":{"theme":"light","viewMode":"grid","glassTop":"false","surfaceTop":"custom"},"toolbarPalette":{"panel":"rgba(248, 250, 255, 0.96)","text":"#172033"},"theme":"light","appearance":{"paneMode":"rounded","whiteTone":55,"surfaces":{"light":{"top":{"mode":"solid","color":"#EACB92","endColor":"#EACB92","angle":0,"opacity":100}},"dark":{"top":{"mode":"solid","color":"#1D4B5C","endColor":"#1D4B5C","angle":0,"opacity":100}}}},"platform":"win32","mode":"rounded","rootPanel":"#ffffff","rootText":"#172033","toolbar":{"bounds":{"x":0,"y":0,"width":1200,"height":40},"background":"rgb(234, 203, 146)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"drag","outline":"3px","opacity":"1"},"workspace":{"bounds":{"x":0,"y":40,"width":1200,"height":752},"background":"rgb(216, 216, 216)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"none","outline":"3px","opacity":"1"},"traffic":[{"action":"minimize","bounds":{"x":1077,"y":4,"width":40,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"action":"zoom","bounds":{"x":1117,"y":4,"width":40,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"action":"quit","bounds":{"x":1157,"y":4,"width":40,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"}],"tabs":[{"id":"7072dc10-b25b-4dfd-a172-b9b64245615f","active":true,"title":"Mouse631 page 0","text":"Mouse631 page 0","tooltip":"Mouse631 page 0","titleWeight":"600","buttons":[{"bounds":{"x":37,"y":4,"width":20,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["7px","7px","7px","7px"],"appRegion":"no-drag","outline":"3px","opacity":"0"},{"bounds":{"x":66,"y":12,"width":16,"height":16},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"bounds":{"x":86,"y":4,"width":186,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["7px","7px","7px","7px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"bounds":{"x":0,"y":0,"width":0,"height":0},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["6px","6px","6px","6px"],"appRegion":"no-drag","outline":"3px","opacity":"1"}],"bounds":{"x":42,"y":4,"width":230,"height":32},"background":"rgba(0, 0, 0, 0)","image":"linear-gradient(rgba(248, 250, 255, 0.96) 50%, rgba(0, 0, 0, 0) calc(100% - 1px))","color":"rgb(23, 32, 51)","radii":["9px","9px","9px","9px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"id":"798970a9-9fb1-4ca6-834b-eff8298d50cb","active":false,"title":"Mouse631 page 1","text":"Mouse631 page 1","tooltip":"Mouse631 page 1","titleWeight":"400","buttons":[{"bounds":{"x":268,"y":4,"width":20,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["7px","7px","7px","7px"],"appRegion":"no-drag","outline":"3px","opacity":"0"},{"bounds":{"x":297,"y":12,"width":16,"height":16},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"bounds":{"x":317,"y":4,"width":186,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["7px","7px","7px","7px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"bounds":{"x":0,"y":0,"width":0,"height":0},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["6px","6px","6px","6px"],"appRegion":"no-drag","outline":"3px","opacity":"1"}],"bounds":{"x":273,"y":4,"width":230,"height":32},"background":"rgba(248, 250, 255, 0.96)","image":"none","color":"rgb(23, 32, 51)","radii":["9px","9px","9px","9px"],"appRegion":"no-drag","outline":"3px","opacity":"1"}],"flowCount":0,"panes":[{"id":"p1","tab":"7072dc10-b25b-4dfd-a172-b9b64245615f","bounds":{"x":0,"y":46,"width":597,"height":740},"background":"rgb(216, 216, 216)","image":"none","color":"rgb(23, 32, 51)","radii":["12px","12px","12px","12px"],"appRegion":"none","outline":"3px","opacity":"1"},{"id":"p2","tab":"798970a9-9fb1-4ca6-834b-eff8298d50cb","bounds":{"x":603,"y":46,"width":597,"height":740},"background":"rgb(216, 216, 216)","image":"none","color":"rgb(23, 32, 51)","radii":["12px","12px","12px","12px"],"appRegion":"none","outline":"3px","opacity":"1"}],"dividers":[{"path":"","axis":"x","guide":{"width":"2px","height":"auto","left":"50%","top":"min(12px, 20%)","transform":"none","borderRadius":"0px"},"bounds":{"x":597,"y":46,"width":6,"height":740},"background":"rgb(216, 216, 216)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"none","outline":"3px","opacity":"1"}],"slots":{"p1":"7072dc10-b25b-4dfd-a172-b9b64245615f","p2":"798970a9-9fb1-4ca6-834b-eff8298d50cb"},"tree":{"axis":"x","ratio":0.5,"a":{"id":"p1"},"b":{"id":"p2"}}},{"renderer":{"platform":"win32","version":"6.0.65"},"paintContext":{"theme":"dark","viewMode":"grid","glassTop":"false","surfaceTop":"custom"},"toolbarPalette":{"panel":"rgba(16, 23, 35, 0.96)","text":"#D4D4D4"},"theme":"dark","appearance":{"paneMode":"rounded","whiteTone":55,"surfaces":{"light":{"top":{"mode":"solid","color":"#EACB92","endColor":"#EACB92","angle":0,"opacity":100}},"dark":{"top":{"mode":"solid","color":"#1D4B5C","endColor":"#1D4B5C","angle":0,"opacity":100}}}},"platform":"win32","mode":"rounded","rootPanel":"#19212e","rootText":"#D4D4D4","toolbar":{"bounds":{"x":0,"y":0,"width":1200,"height":40},"background":"rgb(29, 75, 92)","image":"none","color":"rgb(212, 212, 212)","radii":["0px","0px","0px","0px"],"appRegion":"drag","outline":"3px","opacity":"1"},"workspace":{"bounds":{"x":0,"y":40,"width":1200,"height":752},"background":"rgb(53, 67, 87)","image":"none","color":"rgb(212, 212, 212)","radii":["0px","0px","0px","0px"],"appRegion":"none","outline":"3px","opacity":"1"},"traffic":[{"action":"minimize","bounds":{"x":1077,"y":4,"width":40,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(212, 212, 212)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"action":"zoom","bounds":{"x":1117,"y":4,"width":40,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(212, 212, 212)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"action":"quit","bounds":{"x":1157,"y":4,"width":40,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(212, 212, 212)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"}],"tabs":[{"id":"7072dc10-b25b-4dfd-a172-b9b64245615f","active":true,"title":"Mouse631 page 0","text":"Mouse631 page 0","tooltip":"Mouse631 page 0","titleWeight":"600","buttons":[{"bounds":{"x":37,"y":4,"width":20,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(212, 212, 212)","radii":["7px","7px","7px","7px"],"appRegion":"no-drag","outline":"3px","opacity":"0"},{"bounds":{"x":66,"y":12,"width":16,"height":16},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(212, 212, 212)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"bounds":{"x":86,"y":4,"width":186,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(212, 212, 212)","radii":["7px","7px","7px","7px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"bounds":{"x":0,"y":0,"width":0,"height":0},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(212, 212, 212)","radii":["6px","6px","6px","6px"],"appRegion":"no-drag","outline":"3px","opacity":"1"}],"bounds":{"x":42,"y":4,"width":230,"height":32},"background":"rgba(0, 0, 0, 0)","image":"linear-gradient(rgba(16, 23, 35, 0.96) 50%, rgba(0, 0, 0, 0) calc(100% - 1px))","color":"rgb(212, 212, 212)","radii":["9px","9px","9px","9px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"id":"798970a9-9fb1-4ca6-834b-eff8298d50cb","active":false,"title":"Mouse631 page 1","text":"Mouse631 page 1","tooltip":"Mouse631 page 1","titleWeight":"400","buttons":[{"bounds":{"x":268,"y":4,"width":20,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(212, 212, 212)","radii":["7px","7px","7px","7px"],"appRegion":"no-drag","outline":"3px","opacity":"0"},{"bounds":{"x":297,"y":12,"width":16,"height":16},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(212, 212, 212)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"bounds":{"x":317,"y":4,"width":186,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(212, 212, 212)","radii":["7px","7px","7px","7px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"bounds":{"x":0,"y":0,"width":0,"height":0},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(212, 212, 212)","radii":["6px","6px","6px","6px"],"appRegion":"no-drag","outline":"3px","opacity":"1"}],"bounds":{"x":273,"y":4,"width":230,"height":32},"background":"rgba(16, 23, 35, 0.96)","image":"none","color":"rgb(212, 212, 212)","radii":["9px","9px","9px","9px"],"appRegion":"no-drag","outline":"3px","opacity":"1"}],"flowCount":0,"panes":[{"id":"p1","tab":"7072dc10-b25b-4dfd-a172-b9b64245615f","bounds":{"x":0,"y":46,"width":597,"height":740},"background":"rgb(53, 67, 87)","image":"none","color":"rgb(212, 212, 212)","radii":["12px","12px","12px","12px"],"appRegion":"none","outline":"3px","opacity":"1"},{"id":"p2","tab":"798970a9-9fb1-4ca6-834b-eff8298d50cb","bounds":{"x":603,"y":46,"width":597,"height":740},"background":"rgb(53, 67, 87)","image":"none","color":"rgb(212, 212, 212)","radii":["12px","12px","12px","12px"],"appRegion":"none","outline":"3px","opacity":"1"}],"dividers":[{"path":"","axis":"x","guide":{"width":"2px","height":"auto","left":"50%","top":"min(12px, 20%)","transform":"none","borderRadius":"0px"},"bounds":{"x":597,"y":46,"width":6,"height":740},"background":"rgb(53, 67, 87)","image":"none","color":"rgb(212, 212, 212)","radii":["0px","0px","0px","0px"],"appRegion":"none","outline":"3px","opacity":"1"}],"slots":{"p1":"7072dc10-b25b-4dfd-a172-b9b64245615f","p2":"798970a9-9fb1-4ca6-834b-eff8298d50cb"},"tree":{"axis":"x","ratio":0.5,"a":{"id":"p1"},"b":{"id":"p2"}}},{"renderer":{"platform":"win32","version":"6.0.65"},"paintContext":{"theme":"light","viewMode":"grid","glassTop":"false","surfaceTop":"custom"},"toolbarPalette":{"panel":"rgba(248, 250, 255, 0.96)","text":"#172033"},"theme":"light","appearance":{"paneMode":"square","whiteTone":55,"surfaces":{"light":{"top":{"mode":"solid","color":"#EACB92","endColor":"#EACB92","angle":0,"opacity":100}},"dark":{"top":{"mode":"solid","color":"#1D4B5C","endColor":"#1D4B5C","angle":0,"opacity":100}}}},"platform":"win32","mode":"square","rootPanel":"#ffffff","rootText":"#172033","toolbar":{"bounds":{"x":0,"y":0,"width":1200,"height":40},"background":"rgb(234, 203, 146)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"drag","outline":"3px","opacity":"1"},"workspace":{"bounds":{"x":0,"y":40,"width":1200,"height":752},"background":"rgb(216, 216, 216)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"none","outline":"3px","opacity":"1"},"traffic":[{"action":"minimize","bounds":{"x":1077,"y":4,"width":40,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"action":"zoom","bounds":{"x":1117,"y":4,"width":40,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"action":"quit","bounds":{"x":1157,"y":4,"width":40,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"}],"tabs":[{"id":"7072dc10-b25b-4dfd-a172-b9b64245615f","active":true,"title":"Mouse631 page 0","text":"Mouse631 page 0","tooltip":"Mouse631 page 0","titleWeight":"600","buttons":[{"bounds":{"x":37,"y":0,"width":20,"height":40},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"0"},{"bounds":{"x":66,"y":12,"width":16,"height":16},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"bounds":{"x":86,"y":0,"width":186,"height":40},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"bounds":{"x":0,"y":0,"width":0,"height":0},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"}],"bounds":{"x":42,"y":0,"width":230,"height":40},"background":"rgba(0, 0, 0, 0)","image":"linear-gradient(in srgb, color(srgb 0.972549 0.980392 1 / 0.480392) 50%, rgba(0, 0, 0, 0) calc(100% - 1px))","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"id":"798970a9-9fb1-4ca6-834b-eff8298d50cb","active":false,"title":"Mouse631 page 1","text":"Mouse631 page 1","tooltip":"Mouse631 page 1","titleWeight":"400","buttons":[{"bounds":{"x":268,"y":0,"width":20,"height":40},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"0"},{"bounds":{"x":297,"y":12,"width":16,"height":16},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"bounds":{"x":317,"y":0,"width":186,"height":40},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"bounds":{"x":0,"y":0,"width":0,"height":0},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"}],"bounds":{"x":273,"y":0,"width":230,"height":40},"background":"color(srgb 0.972549 0.980392 1 / 0.480392)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"}],"flowCount":0,"panes":[{"id":"p1","tab":"7072dc10-b25b-4dfd-a172-b9b64245615f","bounds":{"x":0,"y":41,"width":600,"height":751},"background":"rgb(216, 216, 216)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"none","outline":"3px","opacity":"1"},{"id":"p2","tab":"798970a9-9fb1-4ca6-834b-eff8298d50cb","bounds":{"x":601,"y":41,"width":599,"height":751},"background":"rgb(216, 216, 216)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"none","outline":"3px","opacity":"1"}],"dividers":[{"path":"","axis":"x","guide":{"width":"1px","height":"auto","left":"0px","top":"min(12px, 20%)","transform":"none","borderRadius":"0px"},"bounds":{"x":600,"y":41,"width":1,"height":751},"background":"rgb(216, 216, 216)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"none","outline":"3px","opacity":"1"}],"slots":{"p1":"7072dc10-b25b-4dfd-a172-b9b64245615f","p2":"798970a9-9fb1-4ca6-834b-eff8298d50cb"},"tree":{"axis":"x","ratio":0.5,"a":{"id":"p1"},"b":{"id":"p2"}}},{"renderer":{"platform":"win32","version":"6.0.65"},"paintContext":{"theme":"dark","viewMode":"grid","glassTop":"false","surfaceTop":"custom"},"toolbarPalette":{"panel":"rgba(16, 23, 35, 0.96)","text":"#D4D4D4"},"theme":"dark","appearance":{"paneMode":"square","whiteTone":55,"surfaces":{"light":{"top":{"mode":"solid","color":"#EACB92","endColor":"#EACB92","angle":0,"opacity":100}},"dark":{"top":{"mode":"solid","color":"#1D4B5C","endColor":"#1D4B5C","angle":0,"opacity":100}}}},"platform":"win32","mode":"square","rootPanel":"#19212e","rootText":"#D4D4D4","toolbar":{"bounds":{"x":0,"y":0,"width":1200,"height":40},"background":"rgb(29, 75, 92)","image":"none","color":"rgb(212, 212, 212)","radii":["0px","0px","0px","0px"],"appRegion":"drag","outline":"3px","opacity":"1"},"workspace":{"bounds":{"x":0,"y":40,"width":1200,"height":752},"background":"rgb(53, 67, 87)","image":"none","color":"rgb(212, 212, 212)","radii":["0px","0px","0px","0px"],"appRegion":"none","outline":"3px","opacity":"1"},"traffic":[{"action":"minimize","bounds":{"x":1077,"y":4,"width":40,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(212, 212, 212)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"action":"zoom","bounds":{"x":1117,"y":4,"width":40,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(212, 212, 212)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"action":"quit","bounds":{"x":1157,"y":4,"width":40,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(212, 212, 212)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"}],"tabs":[{"id":"7072dc10-b25b-4dfd-a172-b9b64245615f","active":true,"title":"Mouse631 page 0","text":"Mouse631 page 0","tooltip":"Mouse631 page 0","titleWeight":"600","buttons":[{"bounds":{"x":37,"y":0,"width":20,"height":40},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(212, 212, 212)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"0"},{"bounds":{"x":66,"y":12,"width":16,"height":16},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(212, 212, 212)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"bounds":{"x":86,"y":0,"width":186,"height":40},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(212, 212, 212)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"bounds":{"x":0,"y":0,"width":0,"height":0},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(212, 212, 212)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"}],"bounds":{"x":42,"y":0,"width":230,"height":40},"background":"rgba(0, 0, 0, 0)","image":"linear-gradient(in srgb, color(srgb 0.0627451 0.0901961 0.137255 / 0.480392) 50%, rgba(0, 0, 0, 0) calc(100% - 1px))","color":"rgb(212, 212, 212)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"id":"798970a9-9fb1-4ca6-834b-eff8298d50cb","active":false,"title":"Mouse631 page 1","text":"Mouse631 page 1","tooltip":"Mouse631 page 1","titleWeight":"400","buttons":[{"bounds":{"x":268,"y":0,"width":20,"height":40},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(212, 212, 212)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"0"},{"bounds":{"x":297,"y":12,"width":16,"height":16},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(212, 212, 212)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"bounds":{"x":317,"y":0,"width":186,"height":40},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(212, 212, 212)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"},{"bounds":{"x":0,"y":0,"width":0,"height":0},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(212, 212, 212)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"}],"bounds":{"x":273,"y":0,"width":230,"height":40},"background":"color(srgb 0.0627451 0.0901961 0.137255 / 0.480392)","image":"none","color":"rgb(212, 212, 212)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px","opacity":"1"}],"flowCount":0,"panes":[{"id":"p1","tab":"7072dc10-b25b-4dfd-a172-b9b64245615f","bounds":{"x":0,"y":41,"width":600,"height":751},"background":"rgb(53, 67, 87)","image":"none","color":"rgb(212, 212, 212)","radii":["0px","0px","0px","0px"],"appRegion":"none","outline":"3px","opacity":"1"},{"id":"p2","tab":"798970a9-9fb1-4ca6-834b-eff8298d50cb","bounds":{"x":601,"y":41,"width":599,"height":751},"background":"rgb(53, 67, 87)","image":"none","color":"rgb(212, 212, 212)","radii":["0px","0px","0px","0px"],"appRegion":"none","outline":"3px","opacity":"1"}],"dividers":[{"path":"","axis":"x","guide":{"width":"1px","height":"auto","left":"0px","top":"min(12px, 20%)","transform":"none","borderRadius":"0px"},"bounds":{"x":600,"y":41,"width":1,"height":751},"background":"rgb(53, 67, 87)","image":"none","color":"rgb(212, 212, 212)","radii":["0px","0px","0px","0px"],"appRegion":"none","outline":"3px","opacity":"1"}],"slots":{"p1":"7072dc10-b25b-4dfd-a172-b9b64245615f","p2":"798970a9-9fb1-4ca6-834b-eff8298d50cb"},"tree":{"axis":"x","ratio":0.5,"a":{"id":"p1"},"b":{"id":"p2"}}}]'''
SOURCE21_POLISH_CHROME_SHA256 = '13d62b3ffec57fd6018cf55b9499e2f82aa0097bf95f00cdbfcbeba7c2689f25'
SOURCE21_POLISH_CHROME = json.loads(SOURCE21_POLISH_CHROME_JSON)
# Exact parent function, retained only to demonstrate the original refusals.
SOURCE21_WINDOWS65_ACTIVE_TAB_PAINT = "def windows_active_tab_paint(value, active):\n    #65 shares the actual neighbouring card's local toolbar paint and fades\n    # only below its midpoint. The old64 root80/20/eight-pixel recipe is invalid.\n    need(value.get('renderer') == {'platform': 'win32', 'version': '6.0.65'},\n         'current active tab has no matching actual renderer identity')\n    context = value.get('paintContext')\n    need(isinstance(context, dict) and set(context) == {'theme', 'viewMode', 'glassTop', 'surfaceTop'}\n         and context['theme'] == value.get('theme') and context['viewMode'] == 'grid'\n         and context['glassTop'] in (None, 'false') and context['surfaceTop'] == 'custom',\n         'current active tab has no matching actual custom non-glass grid context')\n    need(active.get('background') == 'rgba(0, 0, 0, 0)' and active.get('opacity') == '1'\n         and active.get('titleWeight') == '600', 'current active tab base, opacity or title weight differs')\n    palette = value.get('toolbarPalette')\n    need(isinstance(palette, dict) and set(palette) == {'panel', 'text'}, 'actual toolbar-local palette is missing')\n    panel, ink = computed_rgba(palette['panel']), computed_rgba(palette['text'])\n    need(panel[3] > 0 and ink[3] == 1 and same_rgba(computed_rgba(value.get('toolbar', {}).get('color')), ink)\n         and same_rgba(computed_rgba(active.get('color')), ink), 'current active tab no longer uses the actual toolbar-local ink')\n    neighbours = [tab for tab in value.get('tabs', []) if tab is not active]\n    need(neighbours and all(tab.get('active') is False and tab.get('id') != active.get('id')\n                           and tab.get('image') == 'none' and tab.get('opacity') == '1' for tab in neighbours),\n         'current active tab has no distinct opaque-element inactive neighbour')\n    expected = (*panel[:3], panel[3] * (.5 if value.get('mode') == 'square' else 1))\n    for neighbour in neighbours:\n        need(same_rgba(computed_rgba(neighbour.get('background')), expected)\n             and same_rgba(computed_rgba(neighbour.get('color')), ink),\n             'inactive neighbour differs from the actual toolbar-local surface or ink')\n    match = re.fullmatch(\n        r'linear-gradient\\((?:180deg )?in srgb, (.+) 50%, rgba\\(0, 0, 0, 0\\) calc\\(100% - 1px\\)\\)',\n        active.get('image') or '')\n    need(match is not None, 'current active tab does not have its exact two-stop downward sRGB fade')\n    observed = computed_rgba(match[1])\n    need(same_rgba(observed, expected) and all(same_rgba(observed, computed_rgba(tab['background'])) for tab in neighbours),\n         'current active tab surface differs from its actual inactive neighbour')\n\n"
SOURCE21_WINDOWS65_ACTIVE_TAB_PAINT_SHA256 = '8f31f4a69b622903de409dc269af7f0af42a80947979f78c8a4fc60aa98d3ae9'

POLISH65_PRODUCER_BRIDGE = r''''use strict';
// Controlled DOM/computed-style serialization, not a browser or native proof.
// Paint inputs come from shipped CSS declarations and actual Appearance.apply;
// the complete state comes from the installed producer's exported observer.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const rootPath=process.argv[1],read=name=>fs.readFileSync(path.join(rootPath,name),'utf8');
const names={producer:'desktop/mouse-665-windows-retained-643-polish-smoke.cjs',appearance:'desktop/mouse/appearance.js',polish:'desktop/mouse/mac-workspace-polish.css',local:'desktop/mouse/appearance.css',browser:'desktop/mouse/browser.css',glass:'desktop/mouse/chrome-glass.css',view:'desktop/mouse/browser.js',fixture:'desktop/mouse-631-smoke-helpers.cjs'};
const sources=Object.fromEntries(Object.entries(names).map(([key,name])=>[key,read(name)]));
function block(source,opening){assert.equal(source.split(opening).length,2,'unique shipped CSS rule '+opening);return source.split(opening)[1].split('}')[0];}
function declarations(source){return Object.fromEntries(source.split(';').map(value=>value.trim()).filter(Boolean).map(value=>{const at=value.indexOf(':');assert.ok(at>0);return[value.slice(0,at).trim(),value.slice(at+1).replace(/!important$/,'').trim()];}));}
const scope=':root:is([data-platform=darwin],[data-platform=win32])',activeSelector=scope+'[data-theme]:not([data-glass-top=true]) .toolbar #tabstrip .tab-item.active';
const rules={
 root:declarations(block(sources.browser,':root{')),
 dark:declarations(block(sources.browser,'html[data-theme=dark]{')),
 toolbar:declarations(block(sources.polish,scope+' .toolbar{').replace(/\/\*[\s\S]*?\*\//g,'')),
 custom:declarations(block(sources.local,':root[data-surface-top=custom] .toolbar {')),
 customActive:declarations(block(sources.polish,scope+'[data-surface-top=custom] .toolbar{')),
 inactive:declarations(block(sources.polish,scope+'[data-surface-top=custom] .toolbar #tabstrip .tab-item:not(.active){')),
 active:declarations(block(sources.polish,activeSelector+'{')),
 title:declarations(block(sources.polish,activeSelector+' .tab-title{')),
 square:declarations(block(sources.polish,scope+'[data-pane-mode=square][data-view-mode=grid][data-theme] .toolbar #tabstrip .tab-item:not(.active){')),
 squareActive:declarations(block(sources.polish,scope+'[data-pane-mode=square][data-view-mode=grid] .toolbar{--mouse-active-tab-surface:').replace(/^/,'--mouse-active-tab-surface:')),
};
// Source binding is independent of the Python acceptance implementation.
assert.equal(rules.toolbar['--mouse-active-tab-surface'],'var(--bg)');
assert.equal(rules.toolbar['--mouse-active-tab-ink'],'var(--text)');
assert.equal(rules.custom['--panel'],'var(--mouse-top-control)');
assert.equal(rules.custom['--text'],'var(--mouse-top-ink)');
assert.equal(rules.custom.color,'var(--mouse-top-ink)');
assert.equal(rules.customActive['--mouse-active-tab-surface'],'var(--panel)');
assert.equal(rules.inactive.background,'var(--panel)');
assert.equal(rules.inactive.color,'var(--text)');
assert.equal(rules.active.background,'linear-gradient(180deg in srgb,var(--mouse-active-tab-surface) 50%,transparent calc(100% - 1px))');
assert.equal(rules.active.opacity,'1');assert.equal(rules.title['font-weight'],'600');
assert.equal(rules.square.background,'color-mix(in srgb,var(--panel) 50%,transparent)');
assert.equal(rules.square['background-image'],'none');
assert.equal(rules.squareActive['--mouse-active-tab-surface'],rules.square.background);
assert.ok(sources.glass.includes('[data-glass-top=true]'));
assert.ok(sources.fixture.includes("classicTabId:'',aiOpen:false,libraryOpen:false,focusPane:'',focusAI:false"));
const syncView=sources.view.match(/^ function syncView\(\)\{[^\n]+\}$/m);assert.ok(syncView);
const A=require(path.join(rootPath,names.appearance));
const customLiteral=sources.producer.match(/^const CUSTOM=(\{[^\n]+\});$/m);assert.ok(customLiteral);
const CUSTOM=JSON.parse(JSON.stringify(vm.runInNewContext('('+customLiteral[1]+')')));
function rgba(text){if(/^#[\da-f]{6}$/i.test(text))return[...text.slice(1).match(/../g).map(x=>parseInt(x,16)),1];const match=/^rgba?\(([^)]+)\)$/.exec(text);assert.ok(match,'concrete Appearance color '+text);const value=match[1].split(',').map(Number);assert.ok(value.every(Number.isFinite));return value.length===3?[...value,1]:value;}
function cssColor(text){const value=rgba(text);return value[3]===1?'rgb('+value.slice(0,3).join(', ')+')':'rgba('+value.join(', ')+')';}
const six=n=>Number(n.toFixed(6)).toString();
// Model the pinned Blink152 legacy alpha byte before mixing; still a controlled serializer, not Chromium execution.
function serializePaint(expression){const mix=/^color-mix\(in srgb,(.+) (\d+)%,transparent\)$/.exec(expression);if(!mix)return cssColor(expression);const value=rgba(mix[1]),weight=Number(mix[2])/100,alphaByte=Math.round(value[3]*255);return'color(srgb '+value.slice(0,3).map(n=>six(n/255)).join(' ')+' / '+six(alphaByte/255*weight)+')';}
function scene(theme,mode,native={platform:'win32',version:'6.0.65'}){
 const vars=new Map(),html={dataset:{platform:'win32',theme},style:{getPropertyValue:key=>vars.get(key)||'',setProperty:(key,value)=>vars.set(key,String(value)),removeProperty:key=>vars.delete(key)}};
 const appearance=A.apply({paneMode:mode,whiteTone:55,surfaces:CUSTOM},html),surface=A.surfaceInk(appearance,theme,'top');
 assert.equal(vars.get('--mouse-top-control'),surface.control);assert.equal(vars.get('--mouse-top-ink'),surface.ink);
 const globalVars={...rules.root,...(theme==='dark'?rules.dark:{}),...Object.fromEntries(vars)},localVars={...rules.custom,...rules.toolbar,...rules.customActive,...(mode==='square'?rules.squareActive:{})};
 const resolve=(text,local=false,depth=0)=>{assert.ok(depth<10,'acyclic actual custom properties');return text.replace(/var\((--[\w-]+)\)/g,(_,key)=>{const token=(local?localVars[key]:undefined)??globalVars[key];assert.equal(typeof token,'string','actual variable '+key);return resolve(token,local,depth+1);});};
 const panel=resolve('var(--panel)',true),ink=resolve('var(--text)',true),inactive=serializePaint(resolve((mode==='square'?rules.square:rules.inactive).background,true)),surfacePaint=serializePaint(resolve(localVars['--mouse-active-tab-surface'],true));
 const image=rules.active.background.replace('var(--mouse-active-tab-surface)',surfacePaint).replace(',transparent ', ',rgba(0, 0, 0, 0) ').replace('in srgb,','in srgb, ').replace(',rgba',', rgba');
 const body={dataset:{}},model={theme,appearance,classicTabId:'',locale:'en',slots:{p1:'owned-tab-0',p2:'owned-tab-1'},tree:{axis:'x',ratio:.5,a:{id:'p1'},b:{id:'p2'}}};
 const returnButton={hidden:false,title:'',setAttribute(){},querySelector(){return{textContent:''};}};
 const document={documentElement:html,body};
 // Model the live controller dependency and observe the state at notification,
 // rather than suppressing the actual syncView call with an absent controller.
 const gestureCalls=[],desktopUI={gesture:{sync(){gestureCalls.push({classicTabId:model.classicTabId,bodyView:body.dataset.viewMode,rootView:html.dataset.viewMode,returnHidden:returnButton.hidden});return Promise.resolve(true);}}};
 vm.runInNewContext('('+syncView[0]+')()',{N:native,m:model,document,desktopUI,$:selector=>{assert.equal(selector,'#return-to-grid');return returnButton;}});
 assert.deepEqual(gestureCalls,[{classicTabId:'',bodyView:'grid',rootView:'grid',returnHidden:true}],'Actual syncView must notify the gesture after updating grid DOM');
 assert.equal(html.dataset.viewMode,'grid');assert.equal(returnButton.hidden,true);
 const base={backgroundColor:'rgba(0, 0, 0, 0)',backgroundImage:'none',color:cssColor(ink),borderTopLeftRadius:'0px',borderTopRightRadius:'0px',borderBottomRightRadius:'0px',borderBottomLeftRadius:'0px',webkitAppRegion:'no-drag',outlineWidth:'0px',opacity:'1',fontWeight:'400'};
 const node=(bounds,style={})=>({bounds:{...bounds},computed:{...base,...style},dataset:{},children:[],getBoundingClientRect(){return{...this.bounds};}});
 const toolbar=node({x:0,y:0,width:1200,height:40},{backgroundColor:cssColor(resolve(rules.custom.background,true)),color:cssColor(resolve(rules.custom.color,true))});
 toolbar.computed.getPropertyValue=key=>resolve('var('+key+')',true);
 const workspace=node({x:0,y:40,width:1200,height:752});
 const tabs=[0,1].map(i=>{const active=i===0,radius=mode==='square'?'0px':'9px',tab=node({x:42+i*231,y:mode==='square'?0:4,width:230,height:32},{backgroundColor:active?'rgba(0, 0, 0, 0)':inactive,backgroundImage:active?image:'none',color:cssColor(resolve(active?'var(--mouse-active-tab-ink)':rules.inactive.color,true)),opacity:active?rules.active.opacity:'1',borderTopLeftRadius:radius,borderTopRightRadius:radius,borderBottomRightRadius:radius,borderBottomLeftRadius:radius});tab.dataset.tab='owned-tab-'+i;tab.classList={contains:name=>name==='active'&&active};tab.title='Owned title '+i;const title=node(tab.bounds,{fontWeight:active?rules.title['font-weight']:'400'});title.textContent=title.title=tab.title;tab.children=[title,node(tab.bounds)];tab.querySelector=selector=>{assert.equal(selector,'.tab-title');return title;};return tab;});
 const traffic=['minimize','zoom','quit'].map((action,i)=>{const control=node({x:1077+i*40,y:4,width:40,height:32});control.dataset.window=action;return control;});
 const panes=[0,1].map(i=>{const pane=node({x:i*600,y:40,width:599,height:752});pane.dataset.pane='p'+(i+1);return pane;});
 const divider=node({x:599,y:40,width:mode==='square'?1:6,height:752});divider.dataset={path:'',axis:'x'};divider.guide={width:mode==='square'?'1px':'6px',height:'100%',left:'0px',top:'0px',transform:'none',borderRadius:'0px'};
 document.querySelector=selector=>{const value={'.toolbar':toolbar,'#workspace':workspace}[selector];assert.ok(value,'known actual readback selector '+selector);return value;};
 document.querySelectorAll=selector=>{const value={'#tabstrip .tab-item':tabs,'.traffic-space button':traffic,'#stage .pane':panes,'#stage .divider':[divider],'.mouse-tab-flow':[]}[selector];assert.ok(value,'known actual readback list '+selector);return value;};
 const getComputedStyle=(element,pseudo)=>element===html?{getPropertyValue:key=>resolve('var('+key+')')}:pseudo==='::before'?element.guide:element.computed;
 const unused=new Set(['./mouse-631-smoke-helpers.cjs','electron','./mouse-628-ui-smoke.cjs','./mouse-smoke-frames.cjs','./mouse-smoke-hit-target.cjs','./mouse-633-smoke-helpers.cjs']);
 const module={exports:{}},context={module,exports:module.exports,process,structuredClone,document,getComputedStyle,MouseNative:native,MouseTest:{model},require:name=>{if(unused.has(name))return{};assert.ok(name.startsWith('node:'),'known unused installed module dependency');return require(name);}};
 vm.runInNewContext(sources.producer,context,{filename:names.producer});assert.equal(typeof module.exports.chromeReadback,'function');
 const before=JSON.stringify({html:html.dataset,vars:[...vars],model});const state=module.exports.chromeReadback();assert.equal(JSON.stringify({html:html.dataset,vars:[...vars],model}),before,'actual readback does not mutate its source');
 return{state,palette:surface,localPanel:panel,localText:ink};
}
const states={},palettes={};for(const theme of ['light','dark'])for(const mode of ['rounded','square']){const result=scene(theme,mode);states[theme+'-'+mode]=result.state;palettes[theme+'-'+mode]={...result.palette,panel:result.localPanel,text:result.localText};}
const legacy=scene('light','rounded',{platform:'win32',version:'6.0.64'}).state;assert.equal(Object.hasOwn(legacy,'paintContext'),false);assert.equal(Object.hasOwn(legacy,'toolbarPalette'),false);
process.stdout.write(JSON.stringify({states,palettes,legacy,sourceHashes:Object.fromEntries(Object.entries(sources).map(([key,value])=>[names[key],crypto.createHash('sha256').update(value).digest('hex')])),boundary:'actual Appearance.apply and exported chromeReadback; controlled DOM, geometry and computed-style serialization; no browser/native acceptance'})+'\n');
'''


@functools.lru_cache(maxsize=1)
def polish_observations():
    node = os.environ.get('CODEX_PRIMARY_RUNTIME_NODE') or shutil.which('node')
    if not node:
        raise RuntimeError('The mandatory actual643 observer regression requires Node')
    result = subprocess.run([node, '-e', POLISH65_PRODUCER_BRIDGE, str(Path(__file__).resolve().parents[1])],
                            capture_output=True, text=True, check=False, timeout=30)
    if result.returncode:
        raise AssertionError('Actual Appearance/CSS/643 observer bridge failed: ' + result.stderr)
    return json.loads(result.stdout)


def polish_state(theme='light', mode='rounded'):
    # This complete object comes from the shipped chromeReadback, never from
    # a Python row builder. DOM/layout/computed-style serialization is modeled
    # in the source-bound bridge; no native receipt is synthesized or updated.
    return copy.deepcopy(polish_observations()['states'][theme + '-' + mode])



# Exact native event rows from Source31's original successful retained address
# input receipts, mouse65-native/retained/mouse-windows-smoke-write.json:
# 40,036 bytes; SHA256 bc708ce45f6cd311ce8d828d698cfb8835331c2eb354c4f8348adab3a1ee14e1.
# These are not the missing failed Notebook key events. The surrounding Notebook
# ledger below is explicit unit data; selection fields are projected from those
# two original address selections (0..29 and 0..28), never backfilled evidence.
SOURCE31_SELECT_ALL_EVENTS = [
    {'webContentsId': 2, 'currentShell': True, 'type': 'keyDown', 'key': 'a', 'code': '',
     'control': True, 'alt': False, 'meta': False, 'shift': False, 'isAutoRepeat': False, 'at': 1796693983364},
    {'webContentsId': 2, 'currentShell': True, 'type': 'keyDown', 'key': 'a', 'code': '',
     'control': True, 'alt': False, 'meta': False, 'shift': False, 'isAutoRepeat': False, 'at': 1796693984219},
]


# Controlled65 input-contract fixtures, not installed Windows observations.
NOTEBOOK_HINT_QUERIES = ('Owned button hints query', 'Owned shortcut hints query')


def notebook_capture_preservation(value):
    proof = {key: copy.deepcopy(value[key]) for key in ('pid', 'source', 'execution', 'package', 'installed')}
    proof.update(schema='mouse65-capture-preservation-native/v1', passed=True, version='6.0.65', platform='win32', arch='x64',
                 actualInstalled=True, fixtureOnly=True, physicalUserDeviceVerified=False, rows=[])
    for trigger, query in zip(('button', 'shortcut'), NOTEBOOK_HINT_QUERIES):
        target = {'title': query, 'value': 'https://owned.invalid/' + trigger}
        hints = {'query': query, 'expected': [target], 'ready': {
            'query': query, 'focused': True, 'expanded': 'true', 'open': True, 'visible': True,
            'rows': [{'id': 'address-option-0', 'role': 'option', **target}]}}
        proof['rows'].append({'scene': 'hints', 'theme': 'light', 'selector': '#address-suggestions', 'trigger': trigger, 'hints': hints})
    return proof


def notebook_input_ledger(reader):
    pid = 5336
    clicks = {
        '#notebook-button': 4, '#mouse-notebook [data-note-command="minimize"]': 5,
        '#mouse-notebook [data-note-view="preview"]': 2, '#mouse-notebook [data-note-view="edit"]': 1,
        '#mouse-notebook [data-note-command="copy"]': 1, '#mouse-notebook [data-note-command="find-next"]': 2,
        '#local-preview-dialog [data-preview-action="copy"]': 1,
        '#local-preview-dialog [data-preview-action="edit"]': 1,
        '#local-preview-dialog [data-preview-action="remove"]': 1,
        '#capture-dialog [data-tool="rect"]': 1, '#capture-save-copy': 1, '#capture-close': 1,
        '#history-button': 1, '[data-library="captures"]': 1, '#library-close': 1,
    }
    owner = {'source': 'User32', 'pid': pid, 'posted': True}
    value = {'pid': pid, 'source': {'sha': 'a' * 40, 'runId': '42', 'attempt': '1'},
             'execution': {'sha': 'a' * 40, 'runId': '42', 'attempt': '1'},
             'package': {'name': 'owned.exe', 'size': 1234, 'sha256': 'b' * 64},
             'installed': {'executableSha256': 'c' * 64, 'asarSha256': 'd' * 64}, 'nativeInputs': [
        {**owner, 'selector': selector, 'events': [{'type': 'click', 'trusted': True, 'matches': True}]}
        for selector, count in clicks.items() for _ in range(count)], 'keys': [], 'gestures': []}
    pastes = [
        ('#mouse-notebook .notebook-title', reader.TITLE),
        ('#mouse-notebook .notebook-editor', reader.MARKDOWN),
        ('#mouse-notebook .notebook-find input', 'needle'),
        ('#mouse-notebook .notebook-editor', reader.EDITED_ARCHIVE_TEXT),
    ]
    for index, (selector, text) in enumerate(pastes):
        event = copy.deepcopy(SOURCE31_SELECT_ALL_EVENTS[index % 2])
        length = (29, 28)[index % 2]
        value['keys'].append({**owner, 'name': 'SELECT_ALL', 'selector': selector, 'events': [],
                              'nativeEvents': [event],
                              'selection': {'focused': True, 'start': 0, 'end': length, 'length': length}})
        value['keys'].append({**owner, 'name': 'PASTE', 'selector': selector,
                              'events': [{'type': 'input', 'trusted': True, 'matches': True}],
                              'textSha256': reader.hashlib.sha256(text.encode()).hexdigest(), 'bytes': len(text.encode())})
    for name in ('SAVE', 'SAVE', 'FIND'):
        value['keys'].append({**owner, 'name': name, 'selector': '#mouse-notebook .notebook-editor',
                              'events': [{'type': 'keydown', 'trusted': True, 'matches': True}]})
    for index, text in enumerate(NOTEBOOK_HINT_QUERIES):
        selector = '.pane.active .pane-address input'
        value['keys'].append({**owner, 'name': 'SELECT_ALL', 'selector': selector, 'events': [],
                              'nativeEvents': [copy.deepcopy(SOURCE31_SELECT_ALL_EVENTS[index])],
                              'selection': {'focused': True, 'start': 0, 'end': 29, 'length': 29}})
        value['keys'].append({**owner, 'name': 'PASTE', 'selector': selector,
                              'events': [{'type': 'input', 'trusted': True, 'matches': True}],
                              'textSha256': reader.hashlib.sha256(text.encode()).hexdigest(), 'bytes': len(text.encode())})
    for selector in ('#mouse-notebook .notebook-resize', '#mouse-notebook .notebook-header', '#capture-canvas'):
        value['gestures'].append({**owner, 'selector': selector,
                                  'posts': [{'x': 40 + index, 'y': 80 + index, 'phase': phase, 'posted': True}
                                            for index, phase in enumerate([0] + [1] * 8 + [2])],
                                  'events': [{'type': kind, 'trusted': True, 'matches': True}
                                             for kind in ('pointerdown', 'pointermove', 'pointerup')]})
    chosen = {'source': 'User32', 'pid': pid, 'enabled': True, 'title': 'Удалить локальные копии'}
    value['dialogs'] = [{**owner, 'buttons': [chosen], 'chosen': chosen}]
    return value



def tools_key_ledger(reader):
    # The native events are the original Source31 address receipts above.
    # HEX fields, selection lengths and the complete 8/8/2 ledger are unit data,
    # not claimed Tools execution or additions to an original native report.
    owner = {'pid': 5336, 'source': 'User32', 'posted': True}
    rows = []
    for colors in (('#253149', '#30455E', '#182635'), ('#E5EDF8', '#CCDDEF', '#F3F5FA')):
        fields = list(zip(('top', 'bottom', 'workspace'), colors)) + [('top', 'invalid')]
        for index, (name, text) in enumerate(fields):
            selector = '#surface-' + name + '-color-value'
            rows.append({**owner, 'name': 'SELECT_ALL', 'selector': selector,
                         'nativeEvents': [copy.deepcopy(SOURCE31_SELECT_ALL_EVENTS[index % 2])],
                         'selection': {'focused': True, 'start': 0, 'end': 7, 'length': 7}})
            rows.append({**owner, 'name': 'PASTE', 'selector': selector,
                         'events': [{'type': 'input', 'trusted': True, 'matches': True}],
                         'textSha256': reader.hashlib.sha256(text.encode()).hexdigest(), 'bytes': len(text.encode())})
        rows.append({**owner, 'name': 'ESC', 'selector': '#surface-top-color-value',
                     'events': [{'type': 'keydown', 'trusted': True, 'matches': True}]})
    return rows


def google_default_case(module, platform='win32'):
    """Synthetic reader inputs using the real signed icon; never native proof."""
    source = module.packaged_google_source();ident, signed = source['id'], source['signed']
    icon = source['files']['icons/32.png'];icon_src = 'data:image/png;base64,'+base64.b64encode(icon).decode()
    entry = {'id': ident, 'name': source['name'], 'version': source['version'], 'source': 'chrome-web-store',
             'enabled': True, 'pinned': True, 'actionPopup': True, 'browserAction': True, 'icon': icon_src}
    saved = {'id': ident, 'version': source['version'], 'enabled': True, 'pinned': True,
             'package': '01234567-89ab-cdef-0123-456789abcdef', 'crxSha256': signed['sha256']}
    evidence = {key: signed[key] for key in ('format', 'bytes', 'sha256', 'developerVerified', 'publisherVerified')}
    evidence.update(extensionId=ident, proofs=[{**proof, 'verified': True} for proof in signed['proofs']])
    profile = '/tmp/owned-profile' if platform == 'darwin' else 'C:\\owned\\profile'
    path_type = module.PurePosixPath if platform == 'darwin' else module.PureWindowsPath
    root = path_type(profile) / 'mouse-local-extensions/web-store/packages' / saved['package'] / 'extension'
    value = {'scope': 'packaged-default-google-translate', 'fixtureOnly': False, 'translationVerified': False, 'liveStoreDownloadVerified': False,
             'id': ident, 'version': source['version'], 'entry': entry, 'collectionBefore': [entry], 'collectionAfter': [copy.deepcopy(entry)],
             'profile': profile, 'marker': {'schema': 1, 'googleTranslate': ident}, 'registry': [saved], 'registryAfter': [copy.deepcopy(saved)],
             'packaged': {**evidence, 'path': 'mouse/extension-defaults/google-translate.crx'},
             'signed': {**evidence, 'version': source['version'], 'installedFilesVerified': source['count']},
             'installedPackage': {key: signed[key] for key in ('bytes', 'sha256')},
             'resources': [{'name': name, 'bytes': len(raw), 'sha256': module.hashlib.sha256(raw).hexdigest()} for name, raw in source['files'].items()],
             'session': {'id': ident, 'chromiumId': ident, 'version': source['version'], 'manifestVersion': source['version'], 'popup': 'popup.html', 'path': str(root)}, 'cards': []}
    images = {};extension = {'captures': [], 'inputs': [], 'workspaceBefore': {'pages': [{'webContentsId': 3}]}}
    parent = {'pid': 1234, 'nativeInputs': []}
    def box(x, y, w, h):
        return {'x': x, 'y': y, 'width': w, 'height': h}
    def image_record(area):
        return {'src': icon_src, 'complete': True, 'width': 32, 'height': 32, 'rect': area}
    canonical = module.pixels.decode_png(icon)
    def shot(name, area, dark=False):
        width, height = 800, 600;back = (24, 32, 44) if dark else (240, 244, 250)
        pixels = bytearray(bytes((*back, 255))*(width*height))
        for y in range(area['height']):
            for x in range(area['width']):
                color = module.sample(canonical, int((x+.5)*32/area['width']), int((y+.5)*32/area['height']))
                rgba = [round(color[c]*color[3]/255+back[c]*(1-color[3]/255)) for c in range(3)]+[255]
                offset = ((area['y']+y)*width+area['x']+x)*4;pixels[offset:offset+4] = bytes(rgba)
        images[name] = {'width': width, 'height': height, 'data': bytes(pixels)}
        return {'name': name, 'bounds': box(0, 0, width, height), 'contentBounds': box(0, 0, width, height), 'shellZoom': 1}
    for theme in ('dark', 'light'):
        area = box(128, 260, 28, 28)
        controls = [{'action': action, 'disabled': False, 'rect': box(128+i*80, 320, 76, 30)}
                    for i, action in enumerate(('activate', 'set-enabled', 'set-pinned', 'more'))]
        value['cards'].append({'theme': theme, 'open': True, 'dialog': box(100, 40, 550, 450), 'list': box(114, 160, 520, 280),
                              'row': {'id': ident, 'state': 'enabled', 'rect': box(114, 246, 520, 120),
                                      'name': {'text': source['name'], 'rect': box(170, 260, 390, 20)},
                                      'heading': box(128, 260, 492, 40), 'actions': box(128, 320, 492, 30),
                                      'controls': controls, 'image': image_record(area)}})
        extension['captures'].append(shot('extensions-'+theme+'.png', area, theme == 'dark'))
    area = box(740, 560, 16, 16);value['pin'] = {'pin': {'id': ident, 'title': source['name'], 'image': image_record(area)}}
    extension['pinCapture'] = shot('extensions-pinned.png', area)
    def click(selector):
        row = {'source': 'CGEvent' if platform == 'darwin' else 'User32', 'pid': 1234, 'posted': True, 'webContentsId': 2,
               'selector': selector, 'point': {'x': 740, 'y': 560}, 'events': [{'type': 'click', 'trusted': True, 'matches': True}]}
        parent['nativeInputs'].append(row);extension['inputs'].append(row);return row
    for card in value['cards']:
        trigger = '.mouse-extension-row[data-id="'+ident+'"] [data-action="more"]'
        card['menu'] = {'openInput': click(trigger), 'closeInput': click(trigger),
                        'viewport': box(0, 0, 800, 600), 'rect': box(440, 300, 180, 78),
                        'controls': [{'action': action, 'disabled': False, 'rect': box(445, 305+i*34, 170, 32)}
                                     for i, action in enumerate(('open-store', 'remove'))]}
    nodes = [{'id': 'text-input', 'tag': 'INPUT', 'type': 'text'}, {'id': 'help', 'tag': 'A', 'href': 'https://support.google.com/chrome/answer/173424?hl=en'},
             {'id': 'options-link', 'tag': 'A'}, {'id': 'translate-link', 'tag': 'A', 'href': 'https://translate.google.com/?source=gtx'}]
    value['popup'] = {'pid': 1234, 'windowId': 2, 'parentWindowId': 1, 'ownerWebContentsId': 2, 'webContentsId': 10,
                      'sessionMatches': True, 'visible': True, 'bounds': box(400, 300, 280, 180),
                      'dom': {'id': ident, 'url': 'chrome-extension://'+ident+'/popup.html', 'version': source['version'],
                              'timeOrigin': 1000000, 'readyState': 'complete', 'bodyClass': 'gtx-content', 'bodyText': '2024 Google', 'nodes': nodes},
                      'openInput': click('.mouse-extension-pin[data-id="'+ident+'"]'), 'closeInput': click('#mouse-extensions-button'),
                      'cleanup': {'windowId': 2, 'webContentsId': 10, 'windowDestroyed': True, 'webContentsDestroyed': True, 'registered': False}}
    return value, extension, parent, images


class PackagedGoogleEvidence(unittest.TestCase):
    def test_signed_source_actual_session_card_pin_popup_and_cleanup_are_required(self):
        reader = load('mouse665-windows-controls-evidence.py')
        value, extension, parent, images = google_default_case(reader)
        result = reader.verify_default_google(value, extension, parent, lambda proof: images[proof['name']])
        self.assertTrue(result['genuinePopupDOM']);self.assertFalse(result['translationVerified'])
        changes = [lambda v: v['packaged'].update(sha256='0'*64), lambda v: v['signed'].update(installedFilesVerified=1),
                   lambda v: v['resources'][1].update(sha256='0'*64), lambda v: v['session'].update(path='/foreign/extension'),
                   lambda v: v['collectionAfter'][0].update(pinned=False), lambda v: v['registryAfter'][0].update(enabled=1),
                   lambda v: v['cards'][0]['menu']['controls'].pop(),
                   lambda v: v['cards'][1]['menu']['controls'][0]['rect'].update(x=10),
                   lambda v: v['cards'][0]['menu']['openInput'].update(source='DOM'),
                   lambda v: v['cards'][0]['list'].update(height=40), lambda v: v['pin']['pin'].update(id='fixture'),
                   lambda v: v['popup']['dom'].update(id='b'*32), lambda v: v['popup']['dom']['nodes'][1].update(href='https://foreign.example/'), lambda v: v['popup'].update(webContentsId=3),
                   lambda v: v['popup']['openInput'].update(source='DOM'), lambda v: v['popup']['cleanup'].update(windowDestroyed=False),
                   lambda v: v.update(translationVerified=True)]
        for index, change in enumerate(changes):
            candidate = copy.deepcopy(value);change(candidate)
            with self.subTest(index=index), self.assertRaises(ValueError):
                reader.verify_default_google(candidate, extension, parent, lambda proof: images[proof['name']])

    def test_actual_default_icon_pixels_cannot_be_replaced_by_blank_or_inverted_capture(self):
        reader = load('mouse665-windows-controls-evidence.py')
        value, extension, parent, images = google_default_case(reader)
        for key in images:
            for inverted in (False, True):
                frames = copy.deepcopy(images);raw = frames[key]['data']
                frames[key]['data'] = bytes((255-channel if i%4 != 3 else channel) for i, channel in enumerate(raw)) if inverted else bytes([240, 244, 250, 255])*(800*600)
                with self.subTest(capture=key, inverted=inverted), self.assertRaises(ValueError):
                    reader.verify_default_google(value, extension, parent, lambda proof: frames[proof['name']])




POLISH65_SEARCH_PLACEMENT_BRIDGE = r"""
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.argv[1],file=path.join(root,'desktop/mouse-665-room-capacity.test.cjs'),local=require('node:module').createRequire(file);
const host=new Function('require',fs.readFileSync(file,'utf8')+'\nreturn {renderer,L,Room,Appearance};')(name=>name==='node:test'?()=>{}:local(name));
const searchModule={exports:{}};new Function('require','module','exports',fs.readFileSync(path.join(root,'desktop/mouse-625-search-smoke.cjs'),'utf8'))(name=>name==='electron'?{}:local(name),searchModule,searchModule.exports);
const fixtureRequire=name=>name==='./mouse-625-search-smoke.cjs'?searchModule.exports:local(name);
const source=fs.readFileSync(path.join(root,'desktop/mouse-665-windows-retained-643-polish-smoke.cjs'),'utf8');
const start=source.indexOf('     await theme(color);const savedGrid='),end=source.indexOf("     await click('.pane.active .home-search-engine');",start);
assert.ok(start>=0&&end>start);const currentBoundary=source.slice(start,end);
const parentBoundary="     await theme(color);const savedGrid=await fixture.js('({tree:structuredClone(MouseTest.model.tree),slots:structuredClone(MouseTest.model.slots),active:MouseTest.model.active})');await click('#new-tab');await fixture.until(()=>fixture.js('!!document.querySelector(\".pane.active .home-query\")'),'643 real new tab');const homeId=await fixture.js('MouseTest.model.classicTabId');assert.equal(startService.tabs.has(homeId),true);assert.equal(browser.tabs.has(homeId),false);const row={theme:color,query:QUERY,suggestion:SUGGESTION,tabId:homeId,home:{id:homeId,internal:true,hadNativePage:false},savedGrid,otherBefore:await Promise.all(records.map(fixture.identity)),transport:[],loads:[],externalProviderVerified:false};facts.write.search.push(row);let homePage,wc;";
const finalPredicates=source.match(/assert\.deepEqual\(row\.afterGrid,row\.savedGrid\);/g);
assert.equal(finalPredicates?.length,1);const preserve=new Function('assert','row',finalPredicates[0]);
async function exercise(boundary,currentWindows65=true){
 const f=host.renderer({placed:2,outside:0}),records=f.m.state.tabs.slice(0,2).map((tab,index)=>({id:tab.id,index})),facts={write:{search:[]}},inputs=[];
 const main=()=>f.m.state.tabs.filter(tab=>tab.lane!=='side').map(tab=>tab.id),placed=()=>Object.values(f.m.slots).filter(id=>main().includes(id));
 const document={documentElement:{get dataset(){return{viewMode:f.m.classicTabId?'classic':'grid'};}},
  querySelector(selector){
   if(selector==='#stage')return{getBoundingClientRect:()=>({width:1200,height:800})};
   if(selector==='#room-tabs-button')return{dataset:{count:String(main().length-placed().length)}};
   if(selector==='.pane.active .home-query'||selector==='#stage .pane[data-pane="p0"] .home-page')return f.m.classicTabId?{}:null;
   if(selector==='.pane.active')return{dataset:{pane:f.m.classicTabId?'p0':f.m.active},querySelector:selector=>{assert.equal(selector,'.pane-address input');return{value:''};}};
   throw Error('Unexpected controlled selector '+selector);
  },
  querySelectorAll(selector){assert.equal(selector,'#tabstrip .tab-item');return(f.m.classicTabId?main():placed()).map(tab=>({dataset:{tab}}));}
 };
 const context={MouseTest:{model:f.m,paneTabId:pane=>pane==='p0'?f.m.classicTabId:f.m.slots[pane]},MouseAppearance:host.Appearance,document,structuredClone};
 const identity=async record=>{const tab=f.m.state.tabs.find(tab=>tab.id===record.id);return{id:tab.id,index:record.index,desk:f.m.desktopId,webContentsId:tab.webContentsId,url:tab.url,navigationEpoch:1,identity:'document-'+tab.id,timeOrigin:1000+record.index,field:tab.draft,scrollX:0,scrollY:0,cookie:'owned-cookie',ticks:1};};
 const fixture={js:async code=>structuredClone(vm.runInNewContext(code,context)),identity,until:async(check,label)=>{assert.equal(!!await check(),true,label);}};
 const startService={tabs:new Set()},browser={tabs:new Map(records.map(record=>[record.id,record]))};
 const click=async selector=>{assert.equal(selector,'#new-tab');const opening=f.openPage('mouse://start');await new Promise(setImmediate);f.resolve(f.opens.length-1);await opening;startService.tabs.add(f.m.classicTabId);
  const input={pid:1010,source:'User32',selector,point:{x:20,y:20},at:1,events:[{type:'click',trusted:true,matches:true}]};inputs.push(input);return input;};
 const prepare=new Function('theme','fixture','click','startService','browser','records','ownerScope','currentWindows65','color','QUERY','SUGGESTION','facts','assert','require','return (async()=>{'+boundary+'return row;})()');
 const row=await prepare(async()=>{},fixture,click,startService,browser,records,{platform:'win32',version:'6.0.65'},currentWindows65,'light','mouse browser','mouse browser tips',facts,assert,fixtureRequire);
 row.afterGrid=await fixture.js('({tree:structuredClone(MouseTest.model.tree),slots:structuredClone(MouseTest.model.slots),active:MouseTest.model.active})');
 row.otherAfter=await Promise.all(records.map(identity));
 let error=null;try{preserve(assert,row);}catch(cause){error={code:cause.code,message:cause.message};}
 return{row,inputs,error};
}
(async()=>{
 const current=await exercise(currentBoundary);assert.equal(current.error,null,JSON.stringify(current.error));assert.equal(current.row.savedGrid.active,'p3');assert.equal(current.row.savedGrid.slots.p3,current.row.tabId);
 const parent=await exercise(parentBoundary);assert.equal(parent.error?.code,'ERR_ASSERTION');assert.equal(parent.row.savedGrid.active,'p1');assert.equal(parent.row.afterGrid.active,'p3');
 const legacy=await exercise(currentBoundary,false);assert.equal(legacy.error?.code,'ERR_ASSERTION');assert.equal(legacy.row.homePlacement,undefined);assert.deepEqual(legacy.row.savedGrid,parent.row.savedGrid);
 console.log(JSON.stringify({current,parent,legacy,nativeExecuted:false,actualProductionOpenPage:true}));
})().catch(error=>{console.error(error);process.exitCode=1;});
"""

@functools.lru_cache(maxsize=1)
def polish_search_placement_observations():
    # Actual renderer openPage and installed producer boundary; synthetic DOM,
    # input delivery and native page records are not an installed proof.
    root = Path(__file__).resolve().parents[1]
    result = subprocess.run(['node', '-e', POLISH65_SEARCH_PLACEMENT_BRIDGE, str(root)],
                            cwd=root / 'desktop', capture_output=True, text=True, timeout=20)
    if result.returncode != 0:
        raise AssertionError(result.stderr or result.stdout)
    return json.loads(result.stdout)

def with_polish_search_placement(value):
    observed = copy.deepcopy(polish_search_placement_observations()['current']['row'])
    for key in ('tabId', 'home', 'homePlacement', 'savedGrid', 'afterGrid', 'otherBefore', 'otherAfter'):
        value[key] = observed[key]
    value['after']['id'] = observed['tabId']
    return value


class Windows65NativeContracts(unittest.TestCase):
    def test_source_and_publisher_execution_cannot_be_inferred_from_report(self):
        common = load('mouse665-windows-common.py')
        binding = common.source_identity('a'*40, '42', '2')
        source = {'GITHUB_SHA': 'a'*40, 'GITHUB_RUN_ID': '42', 'GITHUB_RUN_ATTEMPT': '2',
                  'GITHUB_REPOSITORY': 'jeep-jim/OSMINOG', 'GITHUB_REF': 'refs/heads/mouse/windows65-session-continuity'}
        self.assertEqual(common.execution_identity(binding, source), binding)
        publisher = {**source, 'GITHUB_SHA': 'b'*40, 'GITHUB_RUN_ID': '84', 'GITHUB_RUN_ATTEMPT': '1',
                     'GITHUB_REPOSITORY': 'jeep-jim/OSMINOG-Releases', 'GITHUB_REF': 'refs/heads/mouse/publish65-windows-session'}
        self.assertEqual(common.execution_identity(binding, publisher), {'sha': 'b'*40, 'runId': '84', 'attempt': '1'})
        for environment in ({**source, 'GITHUB_SHA': 'b'*40}, {**source, 'GITHUB_RUN_ATTEMPT': '1'},
                            {**publisher, 'GITHUB_REF': 'refs/heads/main'}, {**publisher, 'GITHUB_REPOSITORY': 'unrelated/repository'}):
            with self.assertRaises(ValueError):
                common.execution_identity(binding, environment)
        with self.assertRaises(ValueError):
            common.source_identity('a'*40, True, 1)

    def test_raw_inventory_rejects_duplicates_nonfinite_and_linked_bytes(self):
        common = load('mouse665-windows-common.py')
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            file = root / 'raw.json'
            for content in ('{"ok":true,"ok":false}', '{"n":NaN}', '{"n":1e999}'):
                file.write_text(content)
                with self.assertRaises(ValueError):
                    common.inventory(root)
            file.write_text('{"ok":true}')
            self.assertEqual(len(common.inventory(root)), 1)
            (root / 'alias.json').hardlink_to(file)
            with self.assertRaises(ValueError):
                common.inventory(root)

    def test_acl_flags_require_native_owner_protection_and_single_link(self):
        reader = load('mouse665-windows-tools-evidence.py')
        value = {'private': True, 'ownerTrusted': True, 'protected': True, 'links': 1}
        reader.acl(value)
        for change in ({'private': False}, {'private': 1}, {'ownerTrusted': False}, {'protected': False}, {'links': 2}, {'links': True}, {'extra': 'unreviewed'}):
            with self.assertRaises(ValueError):
                reader.acl({**value, **change})

    def test_material_effective_requires_actual_dwm_readback(self):
        reader = load('mouse665-windows-tools-evidence.py')
        receipt = {'passed': True, 'before': {'fixture': 'preserved'}, 'after': {'fixture': 'preserved'}, 'cases': []}
        for theme in ('dark', 'light'):
            for active in (True, False):
                observed = {'pid': 123, 'windowHandle': '0x1234', 'compositionEnabled': True, 'compositionHresult': 0,
                            'backdropSupported': True, 'backdropType': 3 if active else 1, 'backdropHresult': 0}
                requested = {'top': active, 'bottom': active}
                state = {'platform': 'win32', 'theme': theme, 'requested': requested, 'native': observed,
                         'reducedTransparency': False, 'highContrast': False, 'effective': requested,
                         'material': 'acrylic' if active else None}
                receipt['cases'].append({'theme': theme, 'requested': requested, 'state': state, 'observed': observed})
        self.assertTrue(reader.material(receipt, 123)['acrylicObserved'])
        for mutation in (lambda row: row['observed'].update(pid=124), lambda row: row['observed'].update(backdropType=1),
                         lambda row: row['observed'].update(backdropHresult=-1), lambda row: row['state'].update(highContrast=True)):
            invalid = copy.deepcopy(receipt)
            mutation(invalid['cases'][0])
            with self.assertRaises(ValueError):
                reader.material(invalid, 123)
        unsupported = copy.deepcopy(receipt)
        for row in unsupported['cases']:
            row['observed'].update(backdropSupported=False, backdropType=None, backdropHresult=-1)
            row['state'].update(effective={'top': False, 'bottom': False}, material=None)
        self.assertFalse(reader.material(unsupported, 123)['acrylicObserved'])

    def test_native_receipt_without_complete_phases_cannot_claim_pass(self):
        reader = load('mouse665-windows-native.py')
        binding = {'sha': 'a'*40, 'runId': '42', 'attempt': '1'}
        candidate = {'name': reader.PACKAGE, 'size': 123, 'sha256': 'b'*64}
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            summary = {'schema': 1, 'status': 'PASS', 'version': '6.0.65', 'platform': 'win32', 'arch': 'x64',
                       'source': binding, 'execution': binding, 'package': candidate, 'sourceFiles': {'owned': 'c'*64},
                       'physicalUserDeviceVerified': False, 'publicChannelDownloadVerified': False, 'artifacts': [], 'phases': {}}
            (root / 'summary.json').write_text(json.dumps(summary))
            with patch.object(reader.C, 'candidate_identity', return_value=candidate), patch.object(reader, 'fingerprints', return_value={'owned': 'c'*64}), patch.object(reader, 'inventory', return_value=[]):
                with self.assertRaisesRegex(ValueError, 'required installed phase'):
                    reader.verify(root, root / reader.PACKAGE, root, 'a'*40, '42', '1')
                with self.assertRaisesRegex(ValueError, 'execution'):
                    reader.verify(root, root / reader.PACKAGE, root, 'a'*40, '42', '1', execution={'sha': 'd'*40, 'runId': '55', 'attempt': '1'})

    def test_windows_notebook_rejects_legacy_mac_input(self):
        reader = load('mouse665-windows-notebook-evidence.py')
        value = {'pid': 7, 'keys': [], 'gestures': [], 'dialogs': [], 'nativeInputs': [
            {'selector': selector, 'source': 'User32', 'pid': 7, 'posted': True,
             'events': [{'type': 'click', 'trusted': True, 'matches': True}]}
            for selector in ('#notebook-button', '#mouse-notebook [data-note-command="minimize"]')]}
        reader.validate_inputs(value, 'read')
        value['nativeInputs'][0]['source'] = 'CGEvent'
        with self.assertRaises(ValueError):
            reader.validate_inputs(value, 'read')


    def test_windows_notebook_select_all_matches_actual_source31_native_receipts(self):
        reader = load('mouse665-windows-notebook-evidence.py')
        value = notebook_input_ledger(reader)
        reader.validate_inputs(value, 'write', notebook_capture_preservation(value))
        # Restore only the old command-identity predicate in the current
        # reader. No native event or selection is synthesized by the reader;
        # that predicate rejects these two retained real event shapes.
        source = inspect.getsource(reader.validate_inputs)
        current = "(event.get('code') == 'KeyA' or event.get('key') in ('a', 'A'))"
        self.assertEqual(source.count(current), 1)
        old_source = source.replace(current, "event.get('code') == 'KeyA'")
        namespace = dict(vars(reader))
        exec(compile(old_source, '<Source31 original validate_inputs>', 'exec'), namespace)
        old_validate = namespace['validate_inputs']
        for index, event in enumerate(SOURCE31_SELECT_ALL_EVENTS):
            candidate = notebook_input_ledger(reader)
            for row in candidate['keys']:
                if row['name'] == 'SELECT_ALL':
                    row['nativeEvents'] = [copy.deepcopy(event)]
                    length = (29, 28)[index]
                    row['selection'] = {'focused': True, 'start': 0, 'end': length, 'length': length}
            with self.subTest(original_receipt=index):
                reader.validate_inputs(candidate, 'write', notebook_capture_preservation(candidate))
                with self.assertRaisesRegex(ValueError, 'native Select All'):
                    old_validate(candidate, 'write', notebook_capture_preservation(candidate))
        # Both identities accepted by the actual shell remain valid. Empty
        # fields keep the original full-selection 0..0 behavior.
        for code, key in (('KeyA', ''), ('', 'A'), ('', 'a')):
            candidate = notebook_input_ledger(reader)
            for row in candidate['keys']:
                if row['name'] == 'SELECT_ALL':
                    row['nativeEvents'][0].update(code=code, key=key)
                    row['selection'].update(start=0, end=0, length=0)
            with self.subTest(code=code, key=key):
                reader.validate_inputs(candidate, 'write', notebook_capture_preservation(candidate))
                if code == 'KeyA':
                    old_validate(candidate, 'write', notebook_capture_preservation(candidate))

    def test_windows_notebook_select_all_preserves_native_owner_and_selection_refusals(self):
        reader = load('mouse665-windows-notebook-evidence.py')
        cases = [
            ('event', {'type': 'keyUp'}),
            ('event', {'code': 'KeyB', 'key': 'b'}),
            ('event', {'code': '', 'key': None}),
            ('event', {'code': 'KeyA ', 'key': ''}),
            ('event', {'code': '', 'key': 'a '}),
            ('event', {'code': '', 'key': 'А'}),
            ('event', {'control': False}),
            ('event', {'control': 1}),
            ('event', {'control': None}),
            ('event', {'meta': True}),
            ('event', {'alt': True}),
            ('event', {'shift': True}),
            ('event', {'meta': None}),
            ('event', {'alt': None}),
            ('event', {'shift': None}),
            ('selection', {'focused': False}),
            ('selection', {'focused': 1}),
            ('selection', {'start': 1}),
            ('selection', {'end': 28}),
            ('selection', {'length': 28}),
            ('selection', {'length': -1, 'end': -1}),
            ('selection', {'length': True, 'end': 1}),
            ('key', {'nativeEvents': []}),
            ('key', {'selection': {}}),
            ('key', {'source': 'CGEvent'}),
            ('key', {'pid': 5337}),
            ('key', {'posted': False}),
        ]
        for target, changes in cases:
            candidate = notebook_input_ledger(reader)
            row = candidate['keys'][0]
            field = row['nativeEvents'][0] if target == 'event' else row['selection'] if target == 'selection' else row
            field.update(changes)
            with self.subTest(target=target, changes=changes), self.assertRaises(ValueError):
                reader.validate_inputs(candidate, 'write', notebook_capture_preservation(candidate))
        for mutation in (
            lambda row: row['keys'].pop(),
            lambda row: row['keys'][1]['events'][0].update(trusted=False),
            lambda row: row['keys'][1]['events'][0].update(matches=False),
            lambda row: row['keys'][1].update(textSha256='0' * 64),
        ):
            candidate = notebook_input_ledger(reader)
            mutation(candidate)
            with self.assertRaises(ValueError):
                reader.validate_inputs(candidate, 'write', notebook_capture_preservation(candidate))

    def test_windows_notebook_hints_require_the_exact_bound_capture_pair(self):
        reader = load('mouse665-windows-notebook-evidence.py')
        value = notebook_input_ledger(reader)
        proof = notebook_capture_preservation(value)
        reader.validate_inputs(value, 'write', proof)
        for missing in (None, {}):
            with self.subTest(missing=missing), self.assertRaises(ValueError):
                reader.validate_inputs(value, 'write', missing)
        mutations = [
            lambda p: p.update(schema='other'),
            lambda p: p.update(passed=False),
            lambda p: p.update(passed=1),
            lambda p: p.update(version='6.0.64'),
            lambda p: p.update(platform='darwin'),
            lambda p: p.update(arch='arm64'),
            lambda p: p.update(actualInstalled=False),
            lambda p: p.update(fixtureOnly=False),
            lambda p: p.update(physicalUserDeviceVerified=True),
            lambda p: p.update(pid=p['pid'] + 1),
            lambda p: p['source'].update(sha='e' * 40),
            lambda p: p['execution'].update(runId='43'),
            lambda p: p['package'].update(sha256='e' * 64),
            lambda p: p['installed'].update(asarSha256='e' * 64),
            lambda p: p['rows'].pop(),
            lambda p: p['rows'].append(copy.deepcopy(p['rows'][-1])),
            lambda p: p['rows'].reverse(),
            lambda p: p['rows'][0].update(theme='dark'),
            lambda p: p['rows'][0].update(selector='#other'),
            lambda p: p['rows'][0]['hints'].update(query='unrelated'),
            lambda p: p['rows'][0]['hints']['ready'].update(focused=False),
            lambda p: p['rows'][0]['hints']['expected'][0].update(value='https://foreign.invalid'),
        ]
        for index, mutate in enumerate(mutations):
            candidate = copy.deepcopy(proof)
            mutate(candidate)
            with self.subTest(mutation=index), self.assertRaises(ValueError):
                reader.validate_inputs(value, 'write', candidate)

    def test_windows_notebook_hints_accept_no_missing_extra_or_retargeted_actions(self):
        reader = load('mouse665-windows-notebook-evidence.py')
        value = notebook_input_ledger(reader)
        proof = notebook_capture_preservation(value)
        mutations = [
            lambda v: v.update(keys=v['keys'][:-4]),
            lambda v: v['keys'].extend(copy.deepcopy(v['keys'][-2:])),
            lambda v: v.update(keys=v['keys'][:-4] + v['keys'][-2:] + v['keys'][-4:-2]),
            lambda v: v['keys'][-4].update(name='PASTE'),
            lambda v: v['keys'][-4].update(selector='#mouse-notebook .notebook-editor'),
            lambda v: v['keys'][-3].update(selector='#mouse-notebook .notebook-editor'),
            lambda v: v['keys'][-3].update(textSha256='0' * 64),
            lambda v: v['keys'][-3].update(bytes=v['keys'][-3]['bytes'] + 1),
            lambda v: v['keys'][-3].update(source='CGEvent'),
            lambda v: v['keys'][-3].update(pid=9999),
            lambda v: v['keys'][-3].update(posted=False),
            lambda v: v['keys'][-4]['nativeEvents'][0].update(control=False),
            lambda v: v['keys'][-4]['selection'].update(focused=False),
            lambda v: v['keys'][-3]['events'][0].update(trusted=False),
            lambda v: v['keys'][-3]['events'][0].update(matches=False),
        ]
        for index, mutate in enumerate(mutations):
            candidate = copy.deepcopy(value)
            mutate(candidate)
            with self.subTest(mutation=index), self.assertRaises(ValueError):
                reader.validate_inputs(candidate, 'write', proof)


    def test_windows_tools_select_all_accepts_actual_source31_command_identity(self):
        reader = load('mouse665-windows-controls-evidence.py')
        keys = tools_key_ledger(reader)
        self.assertEqual(reader.Counter(row['name'] for row in keys), {'SELECT_ALL': 8, 'PASTE': 8, 'ESC': 2})
        reader.validate_keys(keys, 5336)
        source = inspect.getsource(reader.validate_keys)
        current = "(event.get('code') == 'KeyA' or event.get('key') in ('a', 'A'))"
        self.assertEqual(source.count(current), 1)
        namespace = dict(vars(reader))
        exec(compile(source.replace(current, "event.get('code') == 'KeyA'"),
                     '<Source32 original validate_keys>', 'exec'), namespace)
        original = namespace['validate_keys']
        for index, event in enumerate(SOURCE31_SELECT_ALL_EVENTS):
            candidate = tools_key_ledger(reader)
            for row in candidate:
                if row['name'] == 'SELECT_ALL':
                    row['nativeEvents'] = [copy.deepcopy(event)]
            with self.subTest(original_receipt=index):
                reader.validate_keys(candidate, 5336)
                with self.assertRaisesRegex(ValueError, r'Ctrl\+A'):
                    original(candidate, 5336)
        for code, key in (('KeyA', ''), ('', 'A')):
            candidate = tools_key_ledger(reader)
            for row in candidate:
                if row['name'] == 'SELECT_ALL':
                    row['nativeEvents'][0].update(code=code, key=key)
            with self.subTest(code=code, key=key):
                reader.validate_keys(candidate, 5336)
                if code == 'KeyA':
                    original(candidate, 5336)

    def test_windows_tools_select_all_keeps_positive_length_counts_and_native_refusals(self):
        reader = load('mouse665-windows-controls-evidence.py')
        cases = [
            ('event', {'type': 'keyUp'}),
            ('event', {'code': 'KeyB', 'key': 'b'}),
            ('event', {'code': '', 'key': None}),
            ('event', {'code': 'KeyA ', 'key': ''}),
            ('event', {'code': '', 'key': 'a '}),
            ('event', {'code': '', 'key': 'А'}),
            ('event', {'control': False}),
            ('event', {'control': 1}),
            ('event', {'control': None}),
            ('event', {'meta': True}),
            ('event', {'alt': True}),
            ('event', {'shift': True}),
            ('event', {'meta': None}),
            ('event', {'alt': None}),
            ('event', {'shift': None}),
            ('selection', {'focused': False}),
            ('selection', {'focused': 1}),
            ('selection', {'start': 1}),
            ('selection', {'end': 6}),
            ('selection', {'length': 6}),
            ('selection', {'start': 0, 'end': 0, 'length': 0}),
            ('selection', {'length': -1, 'end': -1}),
            ('selection', {'length': True, 'end': 1}),
            ('selection', {'length': 7.0}),
            ('key', {'nativeEvents': []}),
            ('key', {'selection': {}}),
            ('key', {'source': 'CGEvent'}),
            ('key', {'pid': 5337}),
            ('key', {'posted': False}),
            ('key', {'posted': 1}),
        ]
        for target, changes in cases:
            candidate = tools_key_ledger(reader)
            row = candidate[0]
            field = row['nativeEvents'][0] if target == 'event' else row['selection'] if target == 'selection' else row
            field.update(changes)
            with self.subTest(target=target, changes=changes), self.assertRaises(ValueError):
                reader.validate_keys(candidate, 5336)
        # Preserve all three exact counts and the independent paste/ESC checks.
        for removed in ('SELECT_ALL', 'PASTE', 'ESC'):
            candidate = tools_key_ledger(reader)
            candidate.pop(next(i for i, row in enumerate(candidate) if row['name'] == removed))
            with self.subTest(removed=removed), self.assertRaisesRegex(ValueError, 'scenarios'):
                reader.validate_keys(candidate, 5336)
        candidate = tools_key_ledger(reader)
        candidate.append(copy.deepcopy(candidate[0]))
        with self.assertRaisesRegex(ValueError, 'scenarios'):
            reader.validate_keys(candidate, 5336)
        for changes in ({'textSha256': '0' * 64}, {'bytes': 0}, {'selector': '#other-owned-field'}):
            candidate = tools_key_ledger(reader)
            candidate[1].update(changes)
            with self.subTest(paste=changes), self.assertRaises(ValueError):
                reader.validate_keys(candidate, 5336)
        for name in ('PASTE', 'ESC'):
            for changes in ({'trusted': False}, {'matches': False}, {'type': 'click'}):
                candidate = tools_key_ledger(reader)
                next(row for row in candidate if row['name'] == name)['events'][0].update(changes)
                with self.subTest(name=name, event=changes), self.assertRaises(ValueError):
                    reader.validate_keys(candidate, 5336)

    def test_windows_65_css_stays_distinct_from_retained_64_receipts(self):
        css = (Path(__file__).resolve().parents[1] / 'desktop/mouse/mac-workspace-polish.css').read_text(encoding='utf-8')
        selector = ':root:is([data-platform=darwin],[data-platform=win32])[data-theme]:not([data-glass-top=true]) .toolbar #tabstrip .tab-item.active'
        self.assertIn('--mouse-active-tab-surface:var(--bg);', css)
        self.assertIn('[data-surface-top=custom] .toolbar{--mouse-active-tab-surface:var(--panel)}', css)
        block = css.split(selector + '{', 1)[1].split('}', 1)[0]
        self.assertIn('background:linear-gradient(180deg in srgb,var(--mouse-active-tab-surface) 50%,transparent calc(100% - 1px))!important;', block)
        self.assertIn('opacity:1;', block)
        self.assertIn(selector + ' .tab-title{font-weight:600}', css)
        # The new CSS is not evidence for64, and renaming an old modeled
        # receipt cannot make it an accepted65 installed observation.
        reader = load('mouse665-windows-retained-643-polish-acceptance.py')
        renamed = polish_state()
        renamed['renderer']['version'] = '6.0.64'
        with self.assertRaisesRegex(ValueError, 'actual renderer identity'):
            reader.chrome(renamed, 'light', 'rounded', 'win32', version='6.0.65')
        with self.assertRaises(ValueError):
            reader.chrome(renamed, 'light', 'rounded', 'win32', version='6.0.65')

    def test_windows_643_retained_fade_preserves_original_raw_counterexample(self):
        reader = load('mouse665-windows-retained-643-polish-acceptance.py')
        raw = copy.deepcopy(SOURCE27_POLISH_CHROME)
        self.assertNotIn('renderer', raw)
        active = [tab for tab in raw['tabs'] if tab['active']]
        self.assertNotIn('opacity', active[0])
        self.assertNotIn('titleWeight', active[0])
        original_predicate = """need(len(active) == 1 and rgb(active[0].get('background')) == rgb(value.get('rootPanel')),
     'active tab does not use the root page paint')"""
        with self.assertRaisesRegex(ValueError, 'expected an opaque computed color'):
            exec(original_predicate, {'need': reader.need, 'rgb': reader.rgb, 'active': active, 'value': raw})
        with self.assertRaisesRegex(ValueError, 'actual renderer identity'):
            reader.chrome(raw, 'light', 'rounded', 'win32', version='6.0.65')
        self.assertEqual(hashlib.sha256(OLD_WINDOWS65_ACTIVE_TAB_PAINT.encode()).hexdigest(),
                         OLD_WINDOWS65_ACTIVE_TAB_PAINT_SHA256)
        namespace = dict(vars(reader))
        exec(compile(OLD_WINDOWS65_ACTIVE_TAB_PAINT, '<exact pre-fix65 active paint>', 'exec'), namespace)
        observed = polish_observations()
        self.assertIn('controlled DOM', observed['boundary'])
        self.assertNotIn('paintContext', observed['legacy'])
        self.assertNotIn('toolbarPalette', observed['legacy'])
        for theme in ('light', 'dark'):
            for mode in ('rounded', 'square'):
                with self.subTest(theme=theme, mode=mode):
                    state = polish_state(theme, mode)
                    self.assertEqual(state, observed['states'][theme + '-' + mode])
                    self.assertEqual(state['toolbarPalette']['panel'], observed['palettes'][theme + '-' + mode]['control'])
                    self.assertEqual(state['toolbarPalette']['text'], observed['palettes'][theme + '-' + mode]['ink'])
                    self.assertNotEqual(reader.computed_rgba(state['rootPanel']), reader.computed_rgba(state['toolbarPalette']['panel']))
                    chosen = next(tab for tab in state['tabs'] if tab['active'])
                    neighbour = next(tab for tab in state['tabs'] if not tab['active'])
                    self.assertAlmostEqual(reader.computed_rgba(neighbour['background'])[3], 245 / 510 if mode == 'square' else .96, delta=.000000500001)
                    with self.assertRaisesRegex(ValueError, 'current active tab (no longer uses the root theme ink|does not have its exact two-stop downward sRGB fade|surface is not the root panel/text 80/20 mix)'):
                        namespace['windows_active_tab_paint'](state, chosen)
                    reader.chrome(state, theme, mode, 'win32', version='6.0.65')
                    chosen['image'] = chosen['image'].replace('linear-gradient(180deg in srgb', 'linear-gradient(in srgb')
                    reader.chrome(state, theme, mode, 'win32', version='6.0.65')

    def test_windows_643_current_fade_rejects_changed_identity_paint_weight_and_stops(self):
        reader = load('mouse665-windows-retained-643-polish-acceptance.py')
        def active(state):
            return next(tab for tab in state['tabs'] if tab['active'])
        def neighbour(state):
            return next(tab for tab in state['tabs'] if not tab['active'])
        def first_color(state, color):
            active(state)['image'] = 'linear-gradient(180deg in srgb, ' + color + ' 50%, rgba(0, 0, 0, 0) calc(100% - 1px))'
        changes = (
            ('missing renderer', lambda s: s.pop('renderer')),
            ('renderer platform', lambda s: s['renderer'].update(platform='darwin')),
            ('renderer version', lambda s: s['renderer'].update(version='6.0.64')),
            ('unbound renderer data', lambda s: s['renderer'].update(source='claimed')),
            ('wrong DOM platform', lambda s: s.update(platform='darwin')),
            ('wrong theme', lambda s: s.update(theme='dark' if s['theme'] == 'light' else 'light')),
            ('missing context', lambda s: s.pop('paintContext')),
            ('unbound context data', lambda s: s['paintContext'].update(source='claimed')),
            ('wrong actual theme', lambda s: s['paintContext'].update(theme='stale')),
            ('classic view', lambda s: s['paintContext'].update(viewMode='classic')),
            ('glass paint', lambda s: s['paintContext'].update(glassTop='true')),
            ('noncustom surface', lambda s: s['paintContext'].update(surfaceTop=None)),
            ('missing local palette', lambda s: s.pop('toolbarPalette')),
            ('unbound local palette', lambda s: s['toolbarPalette'].update(source='claimed')),
            ('wrong local panel', lambda s: s['toolbarPalette'].update(panel='rgba(1, 2, 3, 0.96)')),
            ('wrong local ink', lambda s: s['toolbarPalette'].update(text='#123456')),
            ('wrong local alpha', lambda s: s['toolbarPalette'].update(panel=s['toolbarPalette']['panel'].replace('0.96', '0.95'))),
            ('wrong toolbar ink', lambda s: s['toolbar'].update(color='rgb(1, 2, 3)')),
            ('missing neighbour', lambda s: s['tabs'].remove(neighbour(s))),
            ('unselected state missing', lambda s: neighbour(s).pop('active')),
            ('neighbour image', lambda s: neighbour(s).update(image='linear-gradient(red, blue)')),
            ('neighbour opacity', lambda s: neighbour(s).update(opacity='0.5')),
            ('neighbour RGB', lambda s: neighbour(s).update(background='rgba(1, 2, 3, 0.96)')),
            ('neighbour ink', lambda s: neighbour(s).update(color='rgb(1, 2, 3)')),
            ('neighbour alpha', lambda s: neighbour(s).update(background=neighbour(s)['background'].replace('0.96', '0.95').replace('0.48', '0.49'))),
            ('opaque base', lambda s: active(s).update(background='rgb(255, 255, 255)')),
            ('partial base', lambda s: active(s).update(background='rgba(0, 0, 0, 0.1)')),
            ('missing opacity', lambda s: active(s).pop('opacity')),
            ('partial opacity', lambda s: active(s).update(opacity='0.9')),
            ('missing weight', lambda s: active(s).pop('titleWeight')),
            ('normal weight', lambda s: active(s).update(titleWeight='400')),
            ('numeric weight', lambda s: active(s).update(titleWeight=600)),
            ('wrong active ink', lambda s: active(s).update(color='rgb(234, 203, 146)')),
            ('absent fade', lambda s: active(s).update(image='none')),
            ('wrong first color', lambda s: first_color(s, 'rgba(1, 2, 3, 0.96)')),
            ('wrong alpha', lambda s: first_color(s, 'color(srgb 0.972549 0.980392 1 / 0.5)')),
            ('nonblack transparent tail', lambda s: active(s).update(image=active(s)['image'].replace('rgba(0, 0, 0, 0)', 'rgba(1, 0, 0, 0)'))),
            ('opaque tail', lambda s: active(s).update(image=active(s)['image'].replace('rgba(0, 0, 0, 0)', 'rgb(0, 0, 0)'))),
            ('partial tail', lambda s: active(s).update(image=active(s)['image'].replace('rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0.1)'))),
            ('upward fade', lambda s: active(s).update(image=active(s)['image'].replace('180deg', '0deg'))),
            ('sideways fade', lambda s: active(s).update(image=active(s)['image'].replace('180deg', '90deg'))),
            ('other color space', lambda s: active(s).update(image=active(s)['image'].replace('in srgb', 'in oklab'))),
            ('old eight-pixel plateau', lambda s: active(s).update(image=active(s)['image'].replace(' 50%,', ' calc(100% - 8px),'))),
            ('early midpoint', lambda s: active(s).update(image=active(s)['image'].replace(' 50%,', ' 49%,'))),
            ('late midpoint', lambda s: active(s).update(image=active(s)['image'].replace(' 50%,', ' 51%,'))),
            ('wrong bottom inset', lambda s: active(s).update(image=active(s)['image'].replace('100% - 1px', '100% - 0px'))),
            ('extra stop', lambda s: active(s).update(image=active(s)['image'].replace(' 50%,', ' 50%, rgb(0, 0, 0) 80%,'))),
            ('extra layer', lambda s: active(s).update(image=active(s)['image'] + ', linear-gradient(red, blue)')),
            ('nonfinite color', lambda s: first_color(s, 'color(srgb NaN 0 0)')),
            ('infinite color', lambda s: first_color(s, 'color(srgb Infinity 0 0)')),
            ('outside srgb', lambda s: first_color(s, 'color(srgb 1.01 0 0)')),
            ('negative alpha', lambda s: first_color(s, 'rgba(248, 250, 255, -0.1)')),
            ('unresolved custom color', lambda s: s['toolbarPalette'].update(panel='var(--panel)')),
        )
        for theme in ('light', 'dark'):
            for mode in ('rounded', 'square'):
                for name, change in changes:
                    with self.subTest(theme=theme, mode=mode, name=name):
                        state = polish_state(theme, mode)
                        change(state)
                        with self.assertRaises(ValueError):
                            reader.chrome(state, theme, mode, 'win32', version='6.0.65')

    def test_windows_643_fade_scope_preserves_legacy_predicate_and_native_geometry(self):
        reader = load('mouse665-windows-retained-643-polish-acceptance.py')
        legacy = copy.deepcopy(SOURCE27_POLISH_CHROME)
        next(tab for tab in legacy['tabs'] if tab['active']).update(background='rgb(255, 255, 255)', image='none')
        reader.chrome(legacy, 'light', 'rounded', 'win32')
        reader.chrome(legacy, 'light', 'rounded', 'win32', version='6.0.63')
        mac = copy.deepcopy(legacy)
        mac['platform'] = 'darwin'
        mac['traffic'] = [mac['traffic'][2], mac['traffic'][0], mac['traffic'][1]]
        for control in mac['traffic']:
            control['bounds'].update(width=13, height=13)
            control['radii'] = ['50%'] * 4
        reader.chrome(mac, 'light', 'rounded', 'darwin', version='6.0.65')
        with self.assertRaisesRegex(ValueError, 'actual renderer identity'):
            reader.chrome(legacy, 'light', 'rounded', 'win32', version='6.0.65')
        for name, change in (
            ('multiple active', lambda s: s['tabs'][1].update(active=True)),
            ('duplicate identity', lambda s: s['tabs'][1].update(id=s['tabs'][0]['id'])),
            ('lost title', lambda s: s['tabs'][0].update(tooltip='shortened')),
            ('rounded square child', lambda s: s['tabs'][0]['buttons'][0].update(radii=['1px'] * 4)),
            ('thick divider', lambda s: s['dividers'][0]['bounds'].update(width=2)),
            ('changed native width', lambda s: s['traffic'][0]['bounds'].update(width=39)),
        ):
            with self.subTest(name=name):
                state = polish_state('light', 'square')
                change(state)
                with self.assertRaises(ValueError):
                    reader.chrome(state, 'light', 'square', 'win32', version='6.0.65')

    def test_windows_643_source21_raw_gradient_serializations_keep_parent_refusals(self):
        reader = load('mouse665-windows-retained-643-polish-acceptance.py')
        self.assertEqual(hashlib.sha256(SOURCE21_POLISH_CHROME_JSON.encode()).hexdigest(),
                         SOURCE21_POLISH_CHROME_SHA256)
        self.assertEqual(hashlib.sha256(SOURCE21_WINDOWS65_ACTIVE_TAB_PAINT.encode()).hexdigest(),
                         SOURCE21_WINDOWS65_ACTIVE_TAB_PAINT_SHA256)
        old = dict(vars(reader))
        exec(compile(SOURCE21_WINDOWS65_ACTIVE_TAB_PAINT, '<exact Source21 active paint>', 'exec'), old)
        self.assertEqual([(s['theme'], s['mode']) for s in SOURCE21_POLISH_CHROME],
                         [('light', 'rounded'), ('dark', 'rounded'), ('light', 'square'), ('dark', 'square')])
        for original in SOURCE21_POLISH_CHROME:
            with self.subTest(theme=original['theme'], mode=original['mode']):
                state = copy.deepcopy(original)
                chosen = next(tab for tab in state['tabs'] if tab['active'])
                error = 'two-stop downward sRGB fade' if state['mode'] == 'rounded' else 'inactive neighbour differs'
                with self.assertRaisesRegex(ValueError, error):
                    old['windows_active_tab_paint'](state, chosen)
                reader.chrome(state, state['theme'], state['mode'], 'win32', version='6.0.65')
                self.assertEqual(state, original, 'The replay must not rewrite original facts')
                if state['mode'] == 'rounded':
                    self.assertTrue(chosen['image'].startswith('linear-gradient(rgba('))
                    for prefix in ('in srgb, ', '180deg in srgb, '):
                        explicit = copy.deepcopy(state)
                        active = next(tab for tab in explicit['tabs'] if tab['active'])
                        active['image'] = active['image'].replace('linear-gradient(', 'linear-gradient(' + prefix, 1)
                        reader.chrome(explicit, state['theme'], state['mode'], 'win32', version='6.0.65')
                else:
                    self.assertIn(' / 0.480392)', chosen['image'])
                    self.assertAlmostEqual(reader.computed_rgba(state['tabs'][1]['background'])[3],
                                           245 / 510, delta=.000000500001)

    def test_windows_643_raw_default_space_never_accepts_modern_or_changed_fades(self):
        reader = load('mouse665-windows-retained-643-polish-acceptance.py')
        for original in SOURCE21_POLISH_CHROME:
            first = next(tab for tab in original['tabs'] if tab['active'])['image']
            # Strip only the original explicit space (present in square rows).
            implicit = first.replace('in srgb, ', '')
            changes = {
                'upward': implicit.replace('linear-gradient(', 'linear-gradient(0deg, ', 1),
                'sideways': implicit.replace('linear-gradient(', 'linear-gradient(90deg, ', 1),
                'OKLab': implicit.replace('linear-gradient(', 'linear-gradient(in oklab, ', 1),
                'linear light': implicit.replace('linear-gradient(', 'linear-gradient(in srgb-linear, ', 1),
                'display P3': implicit.replace('linear-gradient(', 'linear-gradient(in display-p3, ', 1),
                'early plateau': first.replace(' 50%,', ' 49%,'),
                'late plateau': first.replace(' 50%,', ' 51%,'),
                'extra stop': first.replace(' 50%,', ' 50%, rgb(0, 0, 0) 75%,'),
                'wrong inset': first.replace('100% - 1px', '100% - 2px'),
                'partial tail': first.replace('rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0.1)'),
                'extra layer': first + ', linear-gradient(red, blue)',
            }
            if original['mode'] == 'square':
                changes['implicit modern stop'] = implicit
            else:
                panel = reader.computed_rgba(original['toolbarPalette']['panel'])
                modern = 'color(srgb ' + ' '.join(format(v, '.6f') for v in panel[:3]) + ' / 0.96)'
                changes['implicit modern stop'] = 'linear-gradient(' + modern + ' 50%, rgba(0, 0, 0, 0) calc(100% - 1px))'
            for name, image in changes.items():
                with self.subTest(theme=original['theme'], mode=original['mode'], change=name):
                    state = copy.deepcopy(original)
                    next(tab for tab in state['tabs'] if tab['active'])['image'] = image
                    with self.assertRaises(ValueError):
                        reader.chrome(state, state['theme'], state['mode'], 'win32', version='6.0.65')

    def test_windows_643_legacy_alpha_byte_is_exact_and_never_a_global_tolerance(self):
        reader = load('mouse665-windows-retained-643-polish-acceptance.py')
        self.assertFalse(reader.same_rgba((0, 0, 0, .480392), (0, 0, 0, .48)))
        self.assertFalse(reader.same_rgba((0, 0, 0, .480393), (0, 0, 0, 245 / 510)))
        for original in (s for s in SOURCE21_POLISH_CHROME if s['mode'] == 'square'):
            for wrong in ('0.48', '0.480391', '0.480393', '0.5'):
                with self.subTest(theme=original['theme'], alpha=wrong):
                    state = copy.deepcopy(original)
                    for tab in state['tabs']:
                        tab['image'] = tab['image'].replace('0.480392', wrong)
                        tab['background'] = tab['background'].replace('0.480392', wrong)
                    with self.assertRaisesRegex(ValueError, 'inactive neighbour differs'):
                        reader.chrome(state, state['theme'], 'square', 'win32', version='6.0.65')
            # Modern input alpha has no legacy byte conversion. The same
            # reader must accept exactly .96/2, and refuse the legacy result.
            state = copy.deepcopy(original)
            panel = reader.computed_rgba(state['toolbarPalette']['panel'])
            state['toolbarPalette']['panel'] = 'color(srgb ' + ' '.join(format(v, '.6f') for v in panel[:3]) + ' / 0.96)'
            with self.assertRaisesRegex(ValueError, 'inactive neighbour differs'):
                reader.chrome(state, state['theme'], 'square', 'win32', version='6.0.65')
            for tab in state['tabs']:
                tab['image'] = tab['image'].replace('0.480392', '0.48')
                tab['background'] = tab['background'].replace('0.480392', '0.48')
            reader.chrome(state, state['theme'], 'square', 'win32', version='6.0.65')

    def test_windows_643_home_mark_matches_selected_theme_and_preserves_source28_counterexample(self):
        reader = load('mouse665-windows-retained-643-polish-acceptance.py')
        legacy = load('test_mouse643_polish.py')
        for theme in ('light', 'dark'):
            with self.subTest(theme=theme):
                value = legacy.search('win32')
                value['theme'] = theme
                value['homeMark']['filter'] = 'invert(1)' if theme == 'dark' else 'none'
                # Source28 retained exactly this historical black-only reader.
                if theme == 'dark':
                    with self.assertRaisesRegex(ValueError, 'black Mouse favicon'):
                        legacy.R.search(value, theme, 1010, 'win32')
                else:
                    legacy.R.search(value, theme, 1010, 'win32')
                with self.assertRaisesRegex(ValueError, 'actual renderer'):
                    reader.search(value, theme, 1010, 'win32', version='6.0.65')
                value['homeMark'].update(renderer={'platform': 'win32', 'version': '6.0.65'}, theme=theme)
                with_polish_search_placement(value)
                before = copy.deepcopy(value)
                reader.search(value, theme, 1010, 'win32', version='6.0.65')
                self.assertEqual(value, before)
        source = Path(reader.__file__).read_text(encoding='utf-8')
        self.assertIn("search(row, theme, pid, platform, version=facts['version'])", source)

    def test_windows_643_home_mark_rejects_stale_identity_artwork_theme_and_search_changes(self):
        reader = load('mouse665-windows-retained-643-polish-acceptance.py')
        base = load('test_mouse643_polish.py').search('win32')
        base['theme'] = 'dark'
        base['homeMark'].update(filter='invert(1)', renderer={'platform': 'win32', 'version': '6.0.65'}, theme='dark')
        with_polish_search_placement(base)
        changes = (
            ('missing renderer', lambda s: s['homeMark'].pop('renderer')),
            ('renderer platform', lambda s: s['homeMark']['renderer'].update(platform='darwin')),
            ('renderer version', lambda s: s['homeMark']['renderer'].update(version='6.0.63')),
            ('extra identity claim', lambda s: s['homeMark']['renderer'].update(source='claimed')),
            ('missing actual theme', lambda s: s['homeMark'].pop('theme')),
            ('wrong actual theme', lambda s: s['homeMark'].update(theme='light')),
            ('wrong search theme', lambda s: s.update(theme='light')),
            ('private artwork', lambda s: s['homeMark'].update(src='mouse-head-private.svg')),
            ('obsolete filter', lambda s: s['homeMark'].update(filter='none')),
            ('partial filter', lambda s: s['homeMark'].update(filter='invert(0.5)')),
            ('extra mark fields', lambda s: s['homeMark'].update(accepted=True)),
            ('untrusted native input', lambda s: next(e for e in s['input']['events'] if e['type'] == 'click').update(trusted=False)),
            ('provider', lambda s: s['provider'].update(engine='yandex')),
            ('second load', lambda s: s['loads'].append(copy.deepcopy(s['loads'][0]))),
            ('saved grid', lambda s: s['afterGrid']['slots'].update(p1='replacement')),
        )
        for name, change in changes:
            with self.subTest(name=name):
                value = copy.deepcopy(base)
                change(value)
                with self.assertRaises(ValueError):
                    reader.search(value, 'dark', 1010, 'win32', version='6.0.65')

    def test_windows_643_search_uses_actual_openpage_placement_and_preserves_original20_refusal(self):
        observed = polish_search_placement_observations()
        self.assertIs(observed['nativeExecuted'], False)
        self.assertIs(observed['actualProductionOpenPage'], True)
        current, parent = observed['current'], observed['parent']
        self.assertIsNone(current['error'])
        self.assertEqual(parent['error']['code'], 'ERR_ASSERTION')
        self.assertEqual(len(parent['row']['savedGrid']['slots']), 2)
        self.assertEqual(len(parent['row']['afterGrid']['slots']), 3)
        self.assertEqual(current['row']['homePlacement']['input'], current['inputs'][0])
        self.assertEqual(current['row']['otherBefore'], current['row']['otherAfter'])
        self.assertEqual(observed['legacy']['row']['savedGrid'], parent['row']['savedGrid'])
        self.assertNotIn('homePlacement', observed['legacy']['row'])
        reader = load('mouse665-windows-retained-643-polish-acceptance.py')
        value = with_polish_search_placement(load('test_mouse643_polish.py').search('win32'))
        value['homeMark'].update(renderer={'platform': 'win32', 'version': '6.0.65'}, theme='light')
        reader.search(value, 'light', 1010, 'win32', version='6.0.65')
        old = copy.deepcopy(value)
        old['savedGrid'] = copy.deepcopy(parent['row']['savedGrid'])
        with self.assertRaisesRegex(ValueError, 'post-new-tab grid'):
            reader.search(old, 'light', 1010, 'win32', version='6.0.65')

    def test_windows_643_search_refuses_missing_foreign_or_changed_newtab_placement(self):
        reader = load('mouse665-windows-retained-643-polish-acceptance.py')
        base = with_polish_search_placement(load('test_mouse643_polish.py').search('win32'))
        base['homeMark'].update(renderer={'platform': 'win32', 'version': '6.0.65'}, theme='light')
        reader.search(base, 'light', 1010, 'win32', version='6.0.65')
        changes = (
            ('missing proof', lambda s: s.pop('homePlacement')),
            ('foreign owner', lambda s: s['homePlacement']['owner'].update(platform='darwin')),
            ('foreign room', lambda s: s['homePlacement']['after'].update(desktopId='foreign')),
            ('stale epoch', lambda s: s['homePlacement']['after'].update(epoch='stale')),
            ('another new tab', lambda s: s['homePlacement']['after']['ids'].append('extra')),
            ('lost old page', lambda s: s['homePlacement']['after']['main'].remove('old-0')),
            ('move existing page', lambda s: s['homePlacement']['after']['slots'].update(p1=s['tabId'])),
            ('wrong active pane', lambda s: s['homePlacement']['after'].update(active='p1')),
            ('changed tree', lambda s: s['homePlacement']['after']['tree'].update(ratio=.7)),
            ('wrong declared result', lambda s: s['homePlacement']['result'].update(pane='p2')),
            ('numeric declared placement', lambda s: s['homePlacement']['result'].update(placed=1)),
            ('pre-creation grid replaced', lambda s: s['homePlacement']['beforeGrid']['slots'].update(p1='other')),
            ('wrong pre-submit view', lambda s: s['homePlacement']['beforeSubmit'].update(pane='p1')),
            ('pre-submit old grid', lambda s: s['homePlacement']['beforeSubmit'].update(grid=copy.deepcopy(s['homePlacement']['beforeGrid']))),
            ('different retained native owner', lambda s: s['otherBefore'][0].update(id='foreign')),
            ('different retained room', lambda s: s['otherBefore'][0].update(desk='foreign')),
            ('search grid changed', lambda s: s['afterGrid']['slots'].update(p1='other')),
            ('search restarted native page', lambda s: s['otherAfter'][0].update(webContentsId=999)),
            ('no native creation click', lambda s: s['homePlacement']['input'].update(selector='#other')),
            ('foreign native creation PID', lambda s: s['homePlacement']['input'].update(pid=999)),
            ('untrusted creation event', lambda s: s['homePlacement']['input']['events'][0].update(trusted=False)),
        )
        for name, change in changes:
            value = copy.deepcopy(base)
            change(value)
            with self.subTest(name=name), self.assertRaises(ValueError):
                reader.search(value, 'light', 1010, 'win32', version='6.0.65')

    def test_windows_643_home_mark_scope_keeps_legacy_and_mac_contract(self):
        reader = load('mouse665-windows-retained-643-polish-acceptance.py')
        fixture = load('test_mouse643_polish.py')
        for platform, version in (('win32', None), ('win32', '6.0.63'), ('darwin', '6.0.65')):
            with self.subTest(platform=platform, version=version):
                value = fixture.search(platform)
                value['theme'] = 'dark'
                reader.search(value, 'dark', 1010, platform, version=version)
                value['homeMark']['filter'] = 'invert(1)'
                with self.assertRaisesRegex(ValueError, 'black Mouse favicon'):
                    reader.search(value, 'dark', 1010, platform, version=version)
                value['homeMark'].update(renderer={'platform': 'win32', 'version': '6.0.65'}, theme='dark')
                with self.assertRaisesRegex(ValueError, 'black Mouse favicon'):
                    reader.search(value, 'dark', 1010, platform, version=version)

    def test_windows_643_hover_uses_the_same_trusted_current_fade_contract(self):
        reader = load('mouse665-windows-retained-643-polish-acceptance.py')
        state = polish_state('light', 'square')
        state['traffic'][2].update(background='rgb(196, 43, 28)', color='rgb(255, 255, 255)')
        point = {'x': 1177, 'y': 20}
        hover = {'state': state, 'action': 'quit', 'point': point, 'actual': dict(point),
                 'delivery': {'warpResult': 0, 'postAccess': True},
                 'events': [{'type': 'pointermove', 'trusted': True, 'matches': True}]}
        bounds = {'x': 0, 'y': 0, 'width': 1200, 'height': 800}
        reader.traffic_hover(hover, 'light', 'win32', bounds, version='6.0.65')
        for name, change in (
            ('renderer', lambda h: h['state']['renderer'].update(version='6.0.63')),
            ('paint', lambda h: h['state']['tabs'][0].update(image='none')),
            ('native pointer', lambda h: h['events'][0].update(trusted=False)),
            ('wrong actual point', lambda h: h['actual'].update(x=0)),
            ('close feedback', lambda h: h['state']['traffic'][2].update(background='rgb(0, 0, 0)')),
        ):
            with self.subTest(name=name):
                invalid = copy.deepcopy(hover)
                change(invalid)
                with self.assertRaises(ValueError):
                    reader.traffic_hover(invalid, 'light', 'win32', bounds, version='6.0.65')

    def test_windows_643_view_sync_bridge_refuses_missing_or_early_gesture_notification(self):
        node = os.environ.get('CODEX_PRIMARY_RUNTIME_NODE') or shutil.which('node')
        self.assertIsNotNone(node, 'The actual643 observer regression requires Node')
        marker = 'const syncView=sources.view.match'
        self.assertEqual(POLISH65_PRODUCER_BRIDGE.count(marker), 1)
        call = 'void desktopUI?.gesture?.sync();'
        remove = 'sources.view=sources.view.replace(' + json.dumps(call) + ',\'\');'
        early = remove + "sources.view=sources.view.replace('function syncView(){','function syncView(){' + " + json.dumps(call) + ');'
        for name, mutation in (('missing notification', remove), ('early notification', early)):
            with self.subTest(name=name):
                bridge = POLISH65_PRODUCER_BRIDGE.replace(marker, mutation + '\n' + marker)
                result = subprocess.run([node, '-e', bridge, str(Path(__file__).resolve().parents[1])],
                                        capture_output=True, text=True, check=False, timeout=30)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn('Actual syncView must notify the gesture after updating grid DOM', result.stderr)




class NativeDialogUser32:
    """Controlled User32 callbacks; this does not emulate Windows ABI or input."""
    pid = 5336

    def __init__(self):
        from types import SimpleNamespace
        self.nodes = {
            100: {'pid': self.pid, 'visible': True, 'minimized': False, 'kind': '#32770',
                  'title': 'Mouse Browser', 'bounds': (300, 200, 800, 500)},
            101: {'pid': self.pid, 'visible': True, 'enabled': True, 'kind': 'Button',
                  'title': 'Удалить &локальные копии', 'bounds': (500, 400, 700, 432)},
        }
        self.children = [101]
        self.enumeration_ok = True
        self.child_reads = []
        self.api = SimpleNamespace(
            EnumWindows=self.enum_windows, EnumChildWindows=self.enum_children,
            GetWindowThreadProcessId=self.owner, GetWindowRect=self.rect,
            GetClassNameW=self.class_name, GetWindowTextW=self.text,
            GetWindowTextLengthW=lambda h: len(self.nodes[h]['title']),
            IsWindowVisible=lambda h: self.nodes[h]['visible'],
            IsWindowEnabled=lambda h: self.nodes[h]['enabled'],
            IsIconic=lambda h: self.nodes[h]['minimized'],
        )
        # Native ctypes functions accept argtypes/restype attributes. These
        # thin controlled callbacks retain the exact helper's call sequence.
        for key, function in vars(self.api).copy().items():
            setattr(self.api, key, lambda *args, function=function: function(*args))

    def enum_windows(self, callback, parameter):
        if not self.enumeration_ok:
            return False
        callback(100, parameter)
        return True

    def enum_children(self, parent, callback, parameter):
        self.child_reads.append(parent)
        for handle in self.children:
            callback(handle, parameter)
        return False  # The actual helper permits EnumChildWindows' zero result.

    def owner(self, handle, pointer):
        pointer._obj.value = self.nodes[handle]['pid']
        return 1

    def rect(self, handle, pointer):
        bounds = self.nodes[handle]['bounds']
        if bounds is None:
            return False
        value = pointer._obj
        value.left, value.top, value.right, value.bottom = bounds
        return True

    def class_name(self, handle, buffer, _length):
        buffer.value = self.nodes[handle]['kind']
        return len(buffer.value)

    def text(self, handle, buffer, _length):
        buffer.value = self.nodes[handle]['title']
        return len(buffer.value)


class Windows64NativeDialogContracts(unittest.TestCase):
    @staticmethod
    def dialog_rows(host, *, original=False):
        import ast
        import ctypes
        from ctypes import wintypes
        import hashlib
        source = Path(__file__).with_name('mouse665-windows-retained.py').read_text(encoding='utf-8')
        tree = ast.parse(source)
        functions = {node.name: ast.get_source_segment(source, node) for node in tree.body
                     if isinstance(node, ast.FunctionDef) and node.name in ('native_windows', 'native_dialog_buttons')}
        if original:
            field = ", 'enabled': True"
            if functions['native_dialog_buttons'].count(field) != 1:
                raise AssertionError('One exact measured enabled field is required')
            functions['native_dialog_buttons'] = functions['native_dialog_buttons'].replace(field, '', 1)
            # Exact original Source34 (9697d832) helper, not a guessed counterexample.
            old = functions['native_dialog_buttons'].encode()
            if len(old) != 2209 or hashlib.sha256(old).hexdigest() != 'b6637101bbe35cbad86bae9a9a657ab3273345368183ead192e180481dc3e07c':
                raise AssertionError('The original native dialog helper bytes differ')
        namespace = {'ctypes': ctypes, 'wintypes': wintypes, 'Path': Path}
        exec(compile('\n\n'.join(functions.values()), '<actual native dialog functions>', 'exec'), namespace)
        # Callback transport is controlled. All PID/class/visibility/enabled/
        # geometry branches below are the unmodified installed Python functions.
        with patch.object(ctypes, 'WINFUNCTYPE', lambda *types: lambda function: function, create=True):
            return namespace['native_dialog_buttons'](host.api, host.pid)

    @staticmethod
    def notebook_confirmations(cases):
        import subprocess
        root = Path(__file__).resolve().parents[1]
        script = r"""
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.argv[1],cases=JSON.parse(fs.readFileSync(0,'utf8'));
const source=fs.readFileSync(path.join(root,'desktop/mouse-665-windows-notebook-smoke.cjs'),'utf8');
const prefix='  const confirmDelete=async()=>{',start=source.indexOf(prefix),end=source.indexOf('\n  };',start);
assert.ok(start>=0&&end>start&&source.indexOf(prefix,start+1)===-1);
const expression=source.slice(start+'  const confirmDelete='.length,end+'\n  };'.length-1);
const {createWindowsInput}=require(path.join(root,'desktop/mouse-windows-input.cjs'));
(async()=>{
 const results=[];
 for(const item of cases){
  const calls=[],report={dialogs:[]};let received=null,reads=0;
  const runtime={platform:'win32',pid:5336,env:{CI:'true',MOUSE_TEST_PROFILE:'C:\\owned\\profile',
    MOUSE_WINDOWS_TEST_PYTHON:'C:\\owned\\python.exe',MOUSE_WINDOWS_TEST_DRIVER:'C:\\owned\\driver.py'}};
  const base=createWindowsInput({runtime,screen:{screenToDipPoint:p=>p,dipToScreenPoint:p=>p},
   spawnSync:(program,args)=>{
    assert.equal(program,runtime.env.MOUSE_WINDOWS_TEST_PYTHON);
    assert.equal(args[0],runtime.env.MOUSE_WINDOWS_TEST_DRIVER);assert.equal(args[1],'--input');
    const action=args[2];calls.push(action);
    if(action==='dialog-buttons'){assert.equal(args[3],String(runtime.pid));
      return{status:0,stdout:'MOUSE_WINDOWS_DIALOG_BUTTONS '+JSON.stringify(item.rows)+'\nMOUSE_WINDOWS_INPUT_OK\n'};}
    assert.ok(action==='mouse'||action==='click');
    return{status:0,stdout:'MOUSE_WINDOWS_INPUT_OK\n'};
   }});
  const native={...base,testDialogButtons:()=>{received=base.testDialogButtons();return received;}};
  const until=async fn=>{reads++;const result=fn();if(!result)throw Error('CONTROLLED_NO_MATCH');return result;};
  const confirm=new Function('native','until','process','assert','report','return ('+expression+');')
    (native,until,{pid:runtime.pid},assert,report);
  let error=null;
  try{await confirm();}catch(failure){error=failure.message;}
  results.push({name:item.name,error,reads,calls,received,dialogs:report.dialogs});
 }
 process.stdout.write(JSON.stringify(results));
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
"""
        result = subprocess.run(['node', '-e', script, str(root)], input=json.dumps(cases),
                                text=True, capture_output=True, check=True, timeout=15)
        return json.loads(result.stdout)

    def test_measured_enabled_row_reaches_actual_notebook_predicate_and_reader(self):
        rows = self.dialog_rows(NativeDialogUser32())
        original = self.dialog_rows(NativeDialogUser32(), original=True)
        self.assertEqual(len(rows), 1)
        self.assertIs(rows[0]['enabled'], True)
        self.assertEqual(rows[0]['title'], 'Удалить локальные копии')
        self.assertEqual([{key: value for key, value in row.items() if key != 'enabled'} for row in rows], original)
        results = self.notebook_confirmations([
            {'name': 'current', 'rows': rows}, {'name': 'original', 'rows': original},
        ])
        current, old = results
        self.assertIsNone(current['error'])
        self.assertEqual(current['reads'], 1)
        self.assertEqual(current['calls'], ['dialog-buttons', 'mouse', 'click'])
        self.assertEqual(len(current['dialogs']), 1)
        self.assertEqual(old['error'], 'CONTROLLED_NO_MATCH')
        self.assertEqual(old['calls'], ['dialog-buttons'])
        self.assertEqual(old['dialogs'], [])
        # The unchanged independent reader consumes the complete existing unit
        # input ledger plus the actual adapter/confirmDelete result. No native
        # dialog poll from the failed Source33 report was recorded or invented.
        reader = load('mouse665-windows-notebook-evidence.py')
        value = notebook_input_ledger(reader)
        value['dialogs'] = current['dialogs']
        reader.validate_inputs(value, 'write', notebook_capture_preservation(value))
        rejected = copy.deepcopy(value)
        rejected['dialogs'][0]['buttons'] = old['received']
        rejected['dialogs'][0]['chosen'] = old['received'][0]
        with self.assertRaisesRegex(ValueError, 'actual own native deletion confirmation missing'):
            reader.validate_inputs(rejected, 'write', notebook_capture_preservation(rejected))

    def test_dialog_discovery_preserves_owned_live_button_refusals(self):
        cases = []
        for name, change in (
            ('foreign top process', lambda h: h.nodes[100].update(pid=9999)),
            ('hidden dialog', lambda h: h.nodes[100].update(visible=False)),
            ('minimized dialog', lambda h: h.nodes[100].update(minimized=True)),
            ('not native dialog', lambda h: h.nodes[100].update(kind='Chrome_WidgetWin_1')),
            ('foreign child process', lambda h: h.nodes[101].update(pid=9999)),
            ('hidden button', lambda h: h.nodes[101].update(visible=False)),
            ('disabled button', lambda h: h.nodes[101].update(enabled=False)),
            ('not button', lambda h: h.nodes[101].update(kind='Static')),
            ('stale button rectangle', lambda h: h.nodes[101].update(bounds=None)),
            ('zero width', lambda h: h.nodes[101].update(bounds=(500, 400, 500, 432))),
            ('negative height', lambda h: h.nodes[101].update(bounds=(500, 432, 700, 400))),
            ('no children', lambda h: h.children.clear()),
        ):
            with self.subTest(name=name):
                host = NativeDialogUser32()
                change(host)
                rows = self.dialog_rows(host)
                self.assertEqual(rows, [])
                if name in ('foreign top process', 'hidden dialog', 'minimized dialog', 'not native dialog'):
                    self.assertEqual(host.child_reads, [])
                cases.append({'name': name, 'rows': rows})
        # This actual API has no executable-path/foreground gate: the modal
        # route supplies its live application's PID. Do not invent either gate.
        host = NativeDialogUser32()
        host.enumeration_ok = False
        with self.assertRaisesRegex(RuntimeError, 'Cannot enumerate real Windows application windows'):
            self.dialog_rows(host)
        rows = self.dialog_rows(NativeDialogUser32())
        for name, changes in (
            ('wrong action title', {'title': 'Отмена'}),
            ('foreign receipt owner', {'pid': 9999}),
            ('disabled receipt', {'enabled': False}),
        ):
            invalid = copy.deepcopy(rows)
            invalid[0].update(changes)
            cases.append({'name': name, 'rows': invalid})
        for result in self.notebook_confirmations(cases):
            with self.subTest(name=result['name']):
                self.assertIsNotNone(result['error'])
                self.assertEqual(result['calls'], ['dialog-buttons'])
                self.assertEqual(result['dialogs'], [])



extension_reader = load('mouse665-windows-controls-evidence.py')

class WindowsExtensionPresentationEvidence(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Execute the actual producer wrapper in its explicitly synthetic Node
        # host. Reused original PNGs are test inputs, never a new native receipt.
        cls.temp = tempfile.TemporaryDirectory(prefix='mouse665-extension-reader-')
        cls.directory = Path(cls.temp.name)
        root = Path(__file__).resolve().parents[1]
        script = r"""
const fs=require('node:fs/promises'),path=require('node:path'),root=process.argv[1],output=process.argv[2];
const file=path.join(root,'desktop/mouse-extensions-ui.test.cjs'),local=require('node:module').createRequire(file),source=await fs.readFile(file,'utf8');
const load=id=>id==='node:test'?{test:()=>{}}:local(id);
const h=new Function('require','__dirname',source+'\nreturn {extensionCaptureHost,extensionPixelsFixture};')(load,path.dirname(file)),fixture=h.extensionPixelsFixture().record;
const extension={cards:fixture.cases.slice(0,2).map(row=>({row:row.entries[0]})),captures:[],pin:{pin:fixture.cases[2].entries[0]},defaultGoogle:{cards:fixture.cases.slice(0,2).map(row=>({row:row.entries[1]})),pin:{pin:fixture.cases[2].entries[1]}},inputs:[{at:0,webContentsId:2}],presentationReadiness:[]};
for(let caseIndex=0;caseIndex<3;caseIndex++){
 const host=await h.extensionCaptureHost({caseIndex,scale:caseIndex===1?2:1});try{
  const accepted=await host.run();if(caseIndex<2)extension.captures.push(accepted);else extension.pinCapture=accepted;
  extension.presentationReadiness.push(host.ledger[0]);for(const name of await fs.readdir(host.directory))await fs.copyFile(path.join(host.directory,name),path.join(output,name));
 }finally{await host.cleanup();}
}
console.log(JSON.stringify({synthetic:true,extension,parent:{pid:process.pid,screenshots:[...extension.captures,extension.pinCapture]},files:(await fs.readdir(output)).filter(name=>name.includes('-attempt-'))}));
"""
        raw = subprocess.check_output(['node', '--input-type=commonjs', '-e', '(async()=>{'+script+'})().catch(error=>{console.error(error);process.exitCode=1;});', str(root), str(cls.directory)], timeout=20)
        cls.value = json.loads(raw)
        cls.cache = {}

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    @classmethod
    def image(cls, proof):
        key = json.dumps({name: proof.get(name) for name in ('name', 'size', 'sha256', 'width', 'height')}, sort_keys=True)
        if key not in cls.cache:
            cls.cache[key] = extension_reader.exact_png(cls.directory, proof)
        return cls.cache[key]

    def verify(self, value=None):
        value = value or self.value
        extension_reader.verify_extension_presentation(value['extension'], value['parent'], self.image, self.image, value['files'])

    def test_actual_producer_wrapper_and_independent_reader_agree_on_all_three_bounded_ledgers(self):
        self.assertIs(self.value['synthetic'], True)
        self.verify()
        for proof in self.value['extension']['presentationReadiness']:
            self.assertEqual(proof['selectedSequence'], 2)
            self.assertIs(proof['attempts'][0]['match']['accepted'], False)
            self.assertIs(proof['attempts'][1]['match']['accepted'], True)

    def test_mac_source30_pixels_are_only_regression_data_and_keep_existing_canonical_probes(self):
        directory = Path(__file__).with_name('fixtures') / 'mouse665-extension-source30'
        fixture = json.loads((directory / 'original.json').read_text())
        for row in fixture['cases']:
            image = extension_reader.exact_png(directory, row['capture'])
            result = extension_reader.extension_frame_match(image, image, row['capture'], {'viewport': row['derivedViewport'], 'entries': row['entries']})
            self.assertIs(result['accepted'], fixture['expectedOriginalCanonicalResult'][row['label']])

    def test_missing_reordered_renamed_or_hidden_attempts_fail_independent_inventory(self):
        changes = [lambda v: v['extension'].pop('presentationReadiness'),
                   lambda v: v['parent']['screenshots'].append(v['extension']['presentationReadiness'][0]['attempts'][0]['native']),
                   lambda v: v['files'].pop(),
                   lambda v: v['files'].append('mouse-665-extensions-dark-attempt-03.png'),
                   lambda v: v['extension']['presentationReadiness'][0]['attempts'].pop(0),
                   lambda v: v['extension']['presentationReadiness'][0]['observations'].pop(),
                   lambda v: v['extension']['presentationReadiness'][0]['operations'].pop(),
                   lambda v: v['extension']['presentationReadiness'][0].update(selectedSequence=True),
                   lambda v: v['extension']['presentationReadiness'][0]['attempts'][0].update(sequence=2),
                   lambda v: v['extension']['presentationReadiness'][0]['attempts'][0]['native'].update(name='unbound.png'),
                   lambda v: v['extension']['presentationReadiness'][0]['attempts'][0]['shell'].update(sha256='0'*64)]
        for change in changes:
            value = copy.deepcopy(self.value); change(value)
            with self.subTest(change=changes.index(change)), self.assertRaises(ValueError): self.verify(value)

    def test_deadline_owner_document_and_readback_backend_remain_strict(self):
        changes = [lambda p: p.update(timeoutMs=4001), lambda p: p.update(maxFrames=21),
                   lambda p: p.update(completedAt=p['startedAt']+4000),
                   lambda p: p['owner'].update(webContentsId=True),
                   lambda p: p['initial'].update(private='true'),
                   lambda p: p['initial'].update(timeOrigin=True),
                   lambda p: p.update(cleanup={'status': 'settled'}),
                   lambda p: p['operations'][1].update(state='pending'),
                   lambda p: p['operations'][1].update(completedAt=p['completedAt']+1),
                   lambda p: p['attempts'][0].update(shellRequestedAt=p['completedAt']+1),
                   lambda p: p['observations'][1]['dom'].update(timeOrigin=200),
                   lambda p: p['observations'][1]['owner'].update(hwnd='999'),
                   lambda p: p['observations'][2].update(at=p['attempts'][0]['nativeStartedAt']-1),
                   lambda p: p['attempts'][0]['native'].update(source='renderer substitute'),
                   lambda p: p['attempts'][0]['shell'].update(source='native substitute'),
                   lambda p: p['attempts'][0]['native'].update(permissionRequested=True)]
        for change in changes:
            value = copy.deepcopy(self.value); change(value['extension']['presentationReadiness'][0])
            with self.subTest(change=changes.index(change)), self.assertRaises(ValueError): self.verify(value)

    def test_claimed_matches_and_accepted_alias_cannot_replace_the_original_pixels(self):
        changes = [lambda p: p['attempts'][0]['match'].update(accepted=True),
                   lambda p: p['attempts'][0]['match'].update(canonicalTolerance=13),
                   lambda p: p['attempts'][0]['match'].update(shellNativeTolerance=3),
                   lambda p: p['readiness']['attempts'][0].update(accepted=True),
                   lambda p: p['attempts'][-1]['match']['icons'][0]['native']['probes'][0]['actual'].__setitem__(0, 0),
                   lambda p: p['acceptedCapture'].update(sha256='0'*64)]
        for change in changes:
            value = copy.deepcopy(self.value); change(value['extension']['presentationReadiness'][0])
            with self.subTest(change=changes.index(change)), self.assertRaises(ValueError): self.verify(value)



    def test_each_windows_attempt_requires_original_unscaled_passive_geometry_and_owner(self):
        proof = self.value['extension']['presentationReadiness'][1]
        self.assertEqual(proof['attempts'][-1]['native']['nativeCapture']['scaleX'], 2)
        changes = [lambda p: p.update(hwnd='999'),
                   lambda p: p['nativeCapture'].update(backend='PrintWindow'),
                   lambda p: p['nativeCapture'].update(source='GetDC'),
                   lambda p: p['nativeCapture'].update(elapsedMs=3501),
                   lambda p: p['nativeCapture'].update(scaleX=1),
                   lambda p: p['nativeCapture']['expectedPhysicalBounds'].update(x=1),
                   lambda p: p['nativeCapture']['cropPixels'].update(x=1),
                   lambda p: p['nativeCapture']['sourcePixelSize'].update(width=1280),
                   lambda p: p['nativeCapture']['display'].update(scaleFactor=1),
                   lambda p: p['nativeCapture']['before']['state'].update(foreground='999'),
                   lambda p: p['nativeCapture']['after']['state'].update(pid=1),
                   lambda p: p['nativeCapture']['before']['state'].update(visible=False),
                   lambda p: p['nativeCapture']['after']['zOrder'].update(overlapping=1),
                   lambda p: p['nativeCapture']['after']['zOrder'].update(reachedOwner=False)]
        for index, change in enumerate(changes):
            value = copy.deepcopy(self.value); change(value['extension']['presentationReadiness'][1]['attempts'][0]['native'])
            with self.subTest(change=index), self.assertRaises(ValueError): self.verify(value)


class WindowsExtensionPresentationInventory(unittest.TestCase):
    def fill(self, directory, *, prefix='', ordinary=10000, attempts=True):
        # These are synthetic inventory bytes only, not image/JSON acceptance.
        for index in range(ordinary): (directory / ('ordinary-'+str(index)+'.txt')).write_bytes(b'')
        if attempts:
            for theme in ('dark', 'light', 'pinned'):
                for sequence in range(1, 21):
                    for suffix in ('', '-shell'):
                        file = directory / (prefix+f'mouse-664-extensions-{theme}-attempt-{sequence:02d}{suffix}.png')
                        file.parent.mkdir(exist_ok=True); file.write_bytes(file.name.encode())

    def test_tools_and_complete_native_inventory_allow_only_their120_attempts_above_ordinary10000(self):
        tools = load('mouse665-windows-tools-evidence.py'); native = load('mouse665-windows-native.py')
        for prefix, inventory in (('', tools.inventory), ('tools/', native.inventory)):
            with self.subTest(prefix=prefix), tempfile.TemporaryDirectory() as temp:
                directory = Path(temp); self.fill(directory, prefix=prefix)
                rows = inventory(directory)
                self.assertEqual(len(rows), 10120)
                files = sorted(file for file in directory.rglob('*') if file.is_file())
                self.assertEqual(rows, [{'file': file.relative_to(directory).as_posix(), 'bytes': file.stat().st_size,
                                         'sha256': hashlib.sha256(file.read_bytes()).hexdigest()} for file in files])
                (directory / 'ordinary-excess.txt').write_bytes(b'x')
                with self.assertRaisesRegex(ValueError, 'missing or unbounded evidence inventory'): inventory(directory)

    def test_wrong_subtree_malformed_excess_or_linked_attempts_are_refused(self):
        for prefix, path in (('', 'nested/mouse-664-extensions-dark-attempt-01.png'),
                             ('tools/', 'elsewhere/mouse-664-extensions-dark-attempt-01.png'),
                             ('tools/', 'mouse-664-extensions-dark-attempt-01.png'),
                             ('', 'mouse-664-extensions-dark-attempt-21.png'),
                             ('', 'mouse-664-extensions-dark-attempt-1.png'),
                             ('', 'mouse-664-extensions-other-attempt-01.png'),
                             ('', 'mouse-664-extensions-dark-attempts-01.png')):
            with self.subTest(path=path), tempfile.TemporaryDirectory() as temp:
                directory = Path(temp); file = directory / path; file.parent.mkdir(exist_ok=True); file.write_bytes(b'x')
                with self.assertRaisesRegex(ValueError, 'invalid extension presentation attempt path or size'):
                    extension_reader.extension_inventory(directory, attempt_prefix=prefix)
        with tempfile.TemporaryDirectory() as temp:
            directory = Path(temp); target = directory / 'ordinary.txt'; target.write_bytes(b'ordinary')
            (directory / 'mouse-664-extensions-dark-attempt-01.png').hardlink_to(target)
            with self.assertRaisesRegex(ValueError, 'single-link'): extension_reader.extension_inventory(directory)

    def test_combined2gib_limit_and_original_json_regular_file_guards_remain(self):
        with tempfile.TemporaryDirectory() as temp:
            directory = Path(temp)
            for index in range(4): (directory / (str(index)+'.txt')).write_bytes(b'synthetic')
            original = extension_reader.common.identity
            def virtual_size(file):
                value = original(file)
                if file.suffix == '.txt': value['size'] = 512 * 1024**2
                return value
            # Only accounting sizes are synthetic; no multi-GB fixture is made.
            with patch.object(extension_reader.common, 'identity', side_effect=virtual_size):
                self.assertEqual(len(extension_reader.extension_inventory(directory)), 4)
                (directory / 'mouse-664-extensions-dark-attempt-01.png').write_bytes(b'x')
                with self.assertRaisesRegex(ValueError, 'missing or unbounded evidence inventory'): extension_reader.extension_inventory(directory)
        with tempfile.TemporaryDirectory() as temp:
            directory = Path(temp); (directory / 'bad.json').write_text('{"x":1,"x":2}')
            with self.assertRaises(ValueError): extension_reader.extension_inventory(directory)


class Windows65UpdateNotificationFixture(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Execute the installed fixture's actual fetch/check statements with
        # production MouseUpdates and badge rendering. Only DOM and waiting
        # are controlled; no network, installer, native input or OS capture.
        root = Path(__file__).resolve().parents[1]
        program = r"""
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.argv[1],source=fs.readFileSync(path.join(root,'desktop/mouse-665-windows-retained-645-smoke.cjs'),'utf8');
const {MouseUpdates}=require(path.join(root,'desktop/mouse-update.cjs')),badge=require(path.join(root,'desktop/mouse/mouse-update-badge.js'));
const uiSource=fs.readFileSync(path.join(root,'desktop/mouse/mouse-620-ui.js'),'utf8');
function uniqueLine(code,part){const rows=code.split('\n').filter(row=>row.includes(part));assert.equal(rows.length,1,part);return rows[0].trim();}
async function exercise(code){
 const declaration=uniqueLine(code,'const VERSION=').split(',REPORT=')[0]+';';
 const installedVersion=new Function(declaration+'return VERSION;')();
 const reset=uniqueLine(code,'async function checkCurrent()'),fetcher=uniqueLine(code,'updates.fetcher=async url=>');
 const offer=uniqueLine(code,"'645 actual update notification'").split('facts.write.update.available=')[0];
 const button={hidden:true,dataset:{},style:{setProperty(){}},setAttribute(){}},document={querySelector:selector=>selector==='#version-button'?button:null};
 const context={document,MouseUpdateBadge:badge};vm.runInNewContext(uiSource,context);
 const updates=new MouseUpdates({app:{getVersion:()=>installedVersion},target:{platform:'win32',arch:'x64'},fetcher:async()=>{throw Error('Unexpected external update request');},emit:state=>context.Mouse620UI.renderUpdate(state,installedVersion)});
 const waits=[],fixture={js:async code=>vm.runInNewContext(code,context),until:async(check,label)=>{waits.push(label);if(!await check())throw Error('CONTROLLED_NOTIFICATION_TIMEOUT: '+label);}};
 const read=()=>({state:{...updates.state},hidden:button.hidden});
 try{
  const run=new Function('updates','fixture','assert','Response','process','read','return (async()=>{'+declaration+'let manifestVersion=VERSION;'+reset+fetcher+'const initial=read();'+offer+'const available=read();await checkCurrent();return {initial,available,current:read()};})()');
  return {ok:true,installedVersion,...await run(updates,fixture,assert,Response,{platform:'win32',arch:'x64'},read),waits};
 }catch(error){return {ok:false,message:error.message,...read(),waits};}
}
(async()=>{
 const current=await exercise(source);
 assert.equal(current.ok,true,JSON.stringify(current));
 assert.equal(current.installedVersion,'6.0.65');
 assert.equal(current.initial.state.phase,'current');assert.equal(current.initial.state.availableVersion,'');assert.equal(current.initial.hidden,true);
 assert.equal(current.available.state.phase,'available');assert.equal(current.available.state.availableVersion,'6.0.66');assert.equal(current.available.hidden,false);
 assert.equal(current.current.state.phase,'current');assert.equal(current.current.state.availableVersion,'');assert.equal(current.current.hidden,true);
 const offer=uniqueLine(source,"'645 actual update notification'"),counterexamples=[];
 for(const version of ['6.0.65','6.0.64']){
  const changed=offer.replace(/manifestVersion='[^']+';/,"manifestVersion='"+version+"';");
  assert.notEqual(changed,offer);const value=await exercise(source.replace(offer,changed));
  assert.equal(value.ok,false);assert.equal(value.message,'CONTROLLED_NOTIFICATION_TIMEOUT: 645 actual update notification');assert.equal(value.state.phase,'current');assert.equal(value.state.availableVersion,'');assert.equal(value.hidden,true);
  counterexamples.push({version,...value});
 }
 console.log(JSON.stringify({current,counterexamples,nativeExecuted:false}));
})().catch(error=>{console.error(error);process.exitCode=1;});
"""
        result = subprocess.run(['node', '-e', program, str(root)], cwd=root,
                                capture_output=True, text=True, timeout=20)
        if result.returncode != 0:
            raise AssertionError(result.stderr or result.stdout)
        cls.observed = json.loads(result.stdout)
        cls.reader = load('mouse665-windows-ui-verify.py')

    def update(self):
        current = self.observed['current']
        return {'fixtureOnly': True, 'externalReleaseVerified': False,
                'available': copy.deepcopy(current['available']['state']),
                'current': copy.deepcopy(current['current']['state'])}

    def test_actual_fixture_checks_newer_offer_then_restores_current_hidden_state(self):
        self.assertFalse(self.observed['nativeExecuted'])
        self.assertEqual(self.observed['current']['waits'],
                         ['645 no permanent version', '645 actual update notification',
                          '645 no permanent version'])
        self.reader.verify_update_entry(self.update(), 'win32')

    def test_equal_source19_offer_and_older_offer_cannot_show_the_notification(self):
        self.assertEqual([row['version'] for row in self.observed['counterexamples']],
                         ['6.0.65', '6.0.64'])
        for row in self.observed['counterexamples']:
            with self.subTest(version=row['version']):
                self.assertFalse(row['ok'])
                self.assertTrue(row['hidden'])
                self.assertEqual(row['state']['phase'], 'current')
                value = self.update()
                value['available'] = copy.deepcopy(row['state'])
                with self.assertRaises(ValueError):
                    self.reader.verify_update_entry(value, 'win32')

    def test_reader_requires_exact_windows_offer_and_preserves_other_guards(self):
        for change in (
                lambda value: value['available'].update(availableVersion='6.0.65'),
                lambda value: value['available'].update(availableVersion='6.0.67'),
                lambda value: value['available'].update(phase='current'),
                lambda value: value['current'].update(phase='available'),
                lambda value: value['current'].update(availableVersion='6.0.66'),
                lambda value: value.update(fixtureOnly=False),
                lambda value: value.update(externalReleaseVerified=True)):
            value = self.update()
            change(value)
            with self.assertRaises(ValueError):
                self.reader.verify_update_entry(value, 'win32')
        historical = self.update()
        historical['available']['availableVersion'] = '6.0.65'
        self.reader.verify_update_entry(historical, 'darwin')
        with self.assertRaises(ValueError):
            self.reader.verify_update_entry(self.update(), 'darwin')
        with self.assertRaises(ValueError):
            self.reader.verify_update_entry(self.update(), 'linux')


if __name__ == '__main__':
    unittest.main()
